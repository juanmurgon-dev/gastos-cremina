// Las funciones de IA tienen que recibir la sesión de la persona,
// no la llave pública del proyecto. supabase-js ya manda el access
// token de la sesión en functions.invoke cuando hay alguien dentro.
import { supabase } from "./supabase-init.js";

export async function invocarIA(nombre, body) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || !session.access_token) {
    return { data: null, error: new Error("Hay que iniciar sesión.") };
  }
  return supabase.functions.invoke(nombre, { body });
}
