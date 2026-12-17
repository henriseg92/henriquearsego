import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/painel-api";
import Login from "../admin/Login";
import { getReport, login, logout } from "./api";
import Dashboard from "./Dashboard";

const Pittol = () => {
  const client = useQueryClient();
  // A própria consulta inicial diz se há sessão: 401 leva ao login.
  const { error, isPending } = useQuery({
    queryKey: ["pittol", "7"],
    queryFn: () => getReport("7"),
    retry: (count, e) => !(e instanceof ApiError && e.status === 401) && count < 1,
  });

  useEffect(() => {
    document.title = "Pittol | Resultados diários";
  }, []);

  const restart = () => client.resetQueries({ queryKey: ["pittol"] });
  const leave = async () => {
    await logout().catch(() => {});
    restart();
  };

  if (isPending) return null;
  if (error instanceof ApiError && error.status === 401) {
    return <Login title="Resultados da Pittol" username="pittol" login={login} onSuccess={restart} />;
  }
  return <Dashboard onLogout={leave} />;
};

export default Pittol;
