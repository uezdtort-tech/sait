import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getPool } from "@/lib/postgrest/pool";

interface LoginRequestBody {
  email: string;
  password: string;
}

export const runtime = "nodejs";

const FRAUD_ACTION = "login";
const MAX_LOGIN_ATTEMPTS_PER_HOUR = 20;

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { email, password } = body;

  // 1. Authenticate via GoTrue (Supabase Auth)
  const supa = getSupabaseServer();
  const { data: authData, error: authError } = await supa.auth.signInWithPassword({
    email,
    password,
  });

  if (authError || !authData?.user?.id) {
    return NextResponse.json(
      { error: "Неверный email или пароль" },
      { status: 401 }
    );
  }

  const userId = authData.user.id;

  // 2. Get roles via getPool (single shared pool, correct DATABASE_URL handling)
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT role FROM public.user_roles WHERE user_id = $1 AND is_active = true`,
    [userId]
  );
  const roles = rows.map((r: any) => r.role);

  // 3. Build session user record
  interface SanitizedUser {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
    loyaltyLevel: string | null;
    bonusBalance: number;
    isVerified: boolean;
    accountType: string | null;
    city: string | null;
  }

  // 4. Return user with roles
  const user: SanitizedUser = {
    id: authData.user.id,
    name: authData.user.user_metadata?.full_name || null,
    email: authData.user.email,
    phone: authData.user.user_metadata?.phone || null,
    loyaltyLevel: authData.user.user_metadata?.loyaltyLevel || null,
    bonusBalance: authData.user.user_metadata?.bonusBalance || 0,
    isVerified: authData.user.email_confirm || false,
    accountType: authData.user.user_metadata?.accountType || null,
    city: authData.user.user_metadata?.city || null,
  };

  return NextResponse.json({ user, roles });
}
