import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  title: string;
  /** Nome com que o navegador guarda a senha: separa a de cada painel. */
  username: string;
  login: (password: string) => Promise<unknown>;
  onSuccess: () => void;
};

const Login = ({ title, username, login, onSuccess }: Props) => {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await login(password);
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível entrar.");
      setSending(false);
    }
  };

  return (
    <main className="min-h-screen grid place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={error ? "login-error" : undefined}
          />
        </div>
        {error && (
          <p id="login-error" role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <Button type="submit" disabled={sending} className="w-full">
          {sending ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </main>
  );
};

export default Login;
