import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_key_change_me_99';
const WEB_PIN = process.env.WEB_PIN || '1234'; // Legacy PIN fallback when email is omitted

const DEMO_USER_EMAIL = 'operator@kafx.local';
const DEMO_USER_NAME = 'Demo Operator';
const DEMO_USER_PASSWORD = process.env.DEMO_USER_PASSWORD || '1234';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const originalBuf = Buffer.from(originalHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (originalBuf.length !== derivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(originalBuf, derivedBuf);
}

function normalizeEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function signAuthToken(user: { id: string; email: string; name: string; role: string }): string {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      timestamp: Date.now(),
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

/**
 * Ensures the built-in quick demo account exists in SQLite.
 */
export async function ensureDemoUser(): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email: DEMO_USER_EMAIL } });
  if (existing) {
    return;
  }

  await prisma.user.create({
    data: {
      name: DEMO_USER_NAME,
      email: DEMO_USER_EMAIL,
      passwordHash: hashPassword(DEMO_USER_PASSWORD),
      role: 'admin',
    },
  });
}

router.post('/register', async (req: Request, res: Response) => {
  try {
    const cleanName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const cleanEmail = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (cleanName.length < 2) {
      return res.status(400).json({ ok: false, error: 'Trader callsign minimal 2 karakter.' });
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ ok: false, error: 'Format email tidak valid.' });
    }

    if (password.length < 4) {
      return res.status(400).json({ ok: false, error: 'Password minimal 4 karakter.' });
    }

    const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      return res.status(409).json({ ok: false, error: 'Email sudah terdaftar. Silakan Sign In.' });
    }

    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        passwordHash: hashPassword(password),
        role: 'user',
      },
      select: {
        id: true,
        name: true,
        email: true,
      },
    });

    return res.status(201).json({
      ok: true,
      message: 'Akun berhasil dibuat. Silakan Sign In untuk verifikasi.',
      user,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ ok: false, error: 'Gagal mendaftarkan akun.' });
  }
});

router.post('/login', async (req: Request, res: Response) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';

    if (cleanEmail) {
      if (!password) {
        return res.status(400).json({ ok: false, error: 'Password dibutuhkan.' });
      }

      if (cleanEmail === DEMO_USER_EMAIL) {
        await ensureDemoUser();
      }

      const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ ok: false, error: 'Email atau password salah.' });
      }

      const token = signAuthToken(user);
      return res.json({
        ok: true,
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
      });
    }

    // Legacy PIN-only login fallback
    if (!pin) {
      return res.status(400).json({ ok: false, error: 'Email dan password dibutuhkan.' });
    }

    if (pin !== WEB_PIN) {
      return res.status(401).json({ ok: false, error: 'PIN Salah' });
    }

    const token = signAuthToken({
      id: 'admin',
      email: 'admin@myfxjournal.local',
      name: 'Admin',
      role: 'admin',
    });

    return res.json({
      ok: true,
      token,
      user: { id: 'admin', name: 'Admin', email: 'admin@myfxjournal.local' },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ ok: false, error: 'Gagal memproses login.' });
  }
});

export default router;
