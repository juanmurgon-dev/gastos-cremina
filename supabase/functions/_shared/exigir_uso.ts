// Comprueba que quien llama es una persona del restaurante y descuenta
// una lectura del tope diario. La llave de Claude no se usa si esto falla.
//
// El tope (40) está repetido en la migración
// 20261214230000_candados_funciones_y_vista.sql. Si se cambia, hay que
// cambiar los dos: el de SQL es el que manda.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

export const LIMITE_DIARIO = 40;

const ROLES = ["owner", "admin", "gerente", "chef", "compras", "barista", "ayudante", "staff"];

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function responder(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

function claveServicio(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS") || "";
  if (!raw) return "";
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (typeof obj.default === "string" && obj.default) return obj.default;
    for (const v of Object.values(obj)) {
      if (typeof v === "string" && v) return v;
    }
  } catch { /* no es JSON */ }
  return "";
}

function rangoRol(rol: string) {
  if (rol === "owner") return 0;
  if (rol === "admin") return 1;
  return 2;
}

// Elige el restaurante igual que mi_org(): dueño, luego admin, luego el más antiguo.
function elegirOrg(filas: { org_id: string; rol: string; creado_en: string }[]) {
  const validas = filas.filter((f) => f.org_id && ROLES.includes(f.rol));
  validas.sort((a, b) => rangoRol(a.rol) - rangoRol(b.rol) || String(a.creado_en).localeCompare(String(b.creado_en)));
  return validas[0] || null;
}

export async function exigirUso(req: Request): Promise<void> {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const service = claveServicio();
  if (!url || !service) throw new HttpError("Falta la configuración del servidor.", 500);

  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || auth.length < 20) {
    throw new HttpError("Hay que iniciar sesión.", 401);
  }
  const jwt = auth.slice(7).trim();

  const admin = createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // getUser valida el token contra Auth. La llave anónima del proyecto
  // pasa la puerta del gateway (es un JWT firmado) pero no es una sesión,
  // así que aquí se rechaza.
  const { data: quien, error: eQuien } = await admin.auth.getUser(jwt);
  if (eQuien || !quien?.user) throw new HttpError("Sesión inválida. Vuelve a entrar.", 401);

  const { data: filas, error: eFilas } = await admin.from("miembros")
    .select("org_id, rol, creado_en")
    .eq("usuario", quien.user.id);
  if (eFilas) throw new HttpError("No pude comprobar el acceso.", 500);
  const miembro = elegirOrg(filas || []);
  if (!miembro) throw new HttpError("No perteneces a ningún restaurante.", 403);

  const { data, error } = await admin.rpc("consumir_uso_ia", {
    p_usuario: quien.user.id,
    p_org: miembro.org_id,
    p_limite: LIMITE_DIARIO,
  });
  if (error) {
    const m = error.message || "";
    if (/no perteneces/i.test(m)) throw new HttpError("No perteneces a ningún restaurante.", 403);
    if (/iniciar sesión/i.test(m) || /no autorizado/i.test(m)) throw new HttpError("Hay que iniciar sesión.", 401);
    throw new HttpError("No pude registrar el uso de IA. Intenta otra vez.", 500);
  }
  const usadas = typeof data === "number" ? data : Number(data);
  if (usadas === -1) {
    throw new HttpError(
      `Llegaste al tope de ${LIMITE_DIARIO} lecturas con IA de hoy. Mañana se reinicia. Mientras, puedes escribir el ticket a mano.`,
      429,
    );
  }
}
