"use client";

import { useState } from "react";
import { Lock } from "lucide-react";

interface LoginScreenProps {
  onLogin: (password: string) => Promise<string | null>; // devolve a mensagem de erro, se houver
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password || sending) return;
    setSending(true);
    setError(await onLogin(password));
    setSending(false);
  }

  return (
    <div className="max-w-sm mx-auto my-16 px-3">
      <form onSubmit={handleSubmit} className="card p-7 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </span>
          <h2 className="font-semibold text-lg text-ink">Acesso à demonstração</h2>
        </div>
        <p className="text-sm text-muted">
          Ambiente restrito à banca avaliadora e à equipe. Todos os dados são fictícios.
        </p>
        <label className="block space-y-1">
          <span className="label">Senha de acesso</span>
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input py-2.5"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!password || sending}
          className="btn btn-primary w-full py-2.5"
        >
          {sending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}
