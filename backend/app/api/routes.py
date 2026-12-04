"""Rotas REST consumidas pelo front. Endpoints síncronos: o FastAPI os executa em threadpool."""
from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, File, UploadFile
from fastapi.responses import FileResponse

from app.api.deps import care_service, protect, whatsapp_channel
from app.channels.whatsapp import WhatsAppChannel
from app.errors import NotFound, PayloadTooLarge
from app.schemas import (CheckInIn, ClinicalPatch, ConfirmExamIn, ConsentIn, DecisionIn,
                         FinalizeIn, MessageIn, PatientCaseOut, PlanContent)
from app.services.care import CareService
from app.services.files import MIME_BY_EXT, STORED_NAME

router = APIRouter(prefix="/api", dependencies=[Depends(protect)])
Care = Depends(care_service)


@router.get("/patients", response_model=list[PatientCaseOut])
def list_patients(care: CareService = Care):
    return care.queue()


@router.get("/patients/{patient_id}", response_model=PatientCaseOut)
def get_patient(patient_id: str, care: CareService = Care):
    return care.view(patient_id)


@router.post("/patients/{patient_id}/consent", response_model=PatientCaseOut)
def consent(patient_id: str, body: ConsentIn, care: CareService = Care):
    return care.set_consent(patient_id, body.accept)


@router.post("/patients/{patient_id}/messages", response_model=PatientCaseOut)
def message(patient_id: str, body: MessageIn, care: CareService = Care):
    return care.receive_message(patient_id, body.text)[0]


@router.post("/patients/{patient_id}/exams", response_model=PatientCaseOut)
def upload_exam(patient_id: str, file: UploadFile = File(...), care: CareService = Care):
    limit = care.settings.max_upload_mb * 1024 * 1024
    content = file.file.read(limit + 1)
    if len(content) > limit:
        raise PayloadTooLarge(f"Arquivo acima de {care.settings.max_upload_mb} MB.")
    return care.upload_exam(patient_id, file.filename, content)[0]


@router.post("/patients/{patient_id}/exams/confirm", response_model=PatientCaseOut)
def confirm_exam(patient_id: str, body: ConfirmExamIn, care: CareService = Care):
    return care.confirm_exam(patient_id, body.creatinina, body.data_exame)


@router.patch("/patients/{patient_id}/clinical-data", response_model=PatientCaseOut)
def clinical_data(patient_id: str, body: ClinicalPatch, care: CareService = Care):
    return care.update_clinical(patient_id, body)


@router.post("/patients/{patient_id}/decision", response_model=PatientCaseOut)
def decision(patient_id: str, body: DecisionIn, care: CareService = Care):
    return care.decide(patient_id, body.action, body.conduct_text)


@router.post("/patients/{patient_id}/plan/preview", response_model=PlanContent)
def preview_plan(patient_id: str, care: CareService = Care):
    return care.preview_plan(patient_id)


@router.post("/patients/{patient_id}/finalize", response_model=PatientCaseOut)
def finalize(patient_id: str, background: BackgroundTasks, body: FinalizeIn | None = None,
             care: CareService = Care, whatsapp: WhatsAppChannel | None = Depends(whatsapp_channel)):
    case, text = care.finalize(patient_id, body.plano if body else None)
    if whatsapp:
        background.add_task(whatsapp.notify_patient, patient_id, text)
    return case


@router.post("/patients/{patient_id}/check-in", response_model=PatientCaseOut)
def check_in(patient_id: str, body: CheckInIn, care: CareService = Care):
    return care.check_in(patient_id, body.status, body.note)[0]


@router.get("/audit")
def audit(care: CareService = Care) -> list[dict]:
    return care.storage.list_audit()


@router.get("/audit/verify")
def audit_verify(care: CareService = Care) -> dict:
    return care.storage.verify_audit()


@router.post("/demo/reset", response_model=list[PatientCaseOut])
def reset(blank: bool = False, care: CareService = Care):
    care.reset(blank)
    return care.queue()


# Fora do router protegido: <img src> não envia cabeçalhos. O nome aleatório (128 bits) é a credencial.
files_router = APIRouter()


@files_router.get("/api/files/{name}")
def uploaded_file(name: str, care: CareService = Care):
    path = care.settings.upload_dir / name
    if not STORED_NAME.match(name) or not path.is_file():
        raise NotFound("Arquivo não encontrado.")
    return FileResponse(path, media_type=MIME_BY_EXT[name.rsplit(".", 1)[1]])
