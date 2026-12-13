import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { requireSession, UnauthenticatedError } from "@/lib/auth";

const LOCK_TTL_MS = 20_000;

type PrinterConfig = Record<string, unknown> & {
  lockClientId?: string;
  lockUntil?: number;
  ownerClientId?: string;
};

const bodySchema = z.object({
  action: z.enum(["check", "claim", "lock", "release"]),
  deviceName: z.string().trim().min(1).max(200),
  clientId: z.string().trim().min(1).max(120),
  deviceId: z.string().trim().max(200).optional(),
});

function readCfg(raw: unknown): PrinterConfig {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
}

function isLockedByOther(cfg: PrinterConfig, clientId: string, now: number) {
  return typeof cfg.lockUntil === "number" && cfg.lockUntil > now && Boolean(cfg.lockClientId) && cfg.lockClientId !== clientId;
}

/**
 * GET /api/printers/lock?clientId=...
 * Returns Bluetooth printer names currently owned by other shops or actively printing on another device.
 */
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    const clientId = new URL(req.url).searchParams.get("clientId") ?? "";
    const now = Date.now();

    const rows = await prisma.printer.findMany({
      where: { isDefault: true, bluetoothDeviceName: { not: null } },
      select: { businessId: true, bluetoothDeviceName: true, config: true },
    });

    const blockedNames: string[] = [];
    for (const r of rows) {
      const name = r.bluetoothDeviceName?.trim();
      if (!name) continue;
      if (r.businessId !== session.businessId) {
        blockedNames.push(name);
      } else if (clientId && isLockedByOther(readCfg(r.config), clientId, now)) {
        blockedNames.push(name);
      }
    }

    return NextResponse.json({ blockedNames: [...new Set(blockedNames)] });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    return NextResponse.json({ blockedNames: [] });
  }
}

/**
 * POST /api/printers/lock
 * Checks/claims ownership or holds a short print lock while a bill is printing.
 */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { action, deviceName, clientId, deviceId } = parsed.data;
    const now = Date.now();

    const matches = await prisma.printer.findMany({
      where: {
        isDefault: true,
        bluetoothDeviceName: { equals: deviceName, mode: "insensitive" },
      },
      select: { id: true, businessId: true, config: true },
    });

    const otherShop = matches.find((m) => m.businessId !== session.businessId);
    if (otherShop && action !== "release") {
      return NextResponse.json(
        { allowed: false, reason: "You can't connect — this printer is currently in use." },
        { status: 409 }
      );
    }

    const mine = await prisma.printer.findFirst({
      where: { businessId: session.businessId, isDefault: true },
      select: { id: true, bluetoothDeviceName: true, config: true },
    });

    if (mine && mine.bluetoothDeviceName?.toLowerCase() === deviceName.toLowerCase()) {
      const cfg = readCfg(mine.config);
      if (action !== "release" && isLockedByOther(cfg, clientId, now)) {
        return NextResponse.json(
          { allowed: false, reason: "You can't connect — this printer is currently in use." },
          { status: 409 }
        );
      }
    }

    if (action === "check") {
      return NextResponse.json({ allowed: true });
    }

    if (action === "release") {
      if (mine) {
        const cfg = readCfg(mine.config);
        if (cfg.lockClientId === clientId) {
          delete cfg.lockClientId;
          delete cfg.lockUntil;
          await prisma.printer.update({ where: { id: mine.id }, data: { config: cfg as object } });
        }
      }
      return NextResponse.json({ allowed: true });
    }

    const nextCfg: PrinterConfig = readCfg(mine?.config);
    if (action === "claim") {
      nextCfg.ownerClientId = clientId;
    } else if (action === "lock") {
      nextCfg.lockClientId = clientId;
      nextCfg.lockUntil = now + LOCK_TTL_MS;
    }

    if (mine) {
      await prisma.printer.update({
        where: { id: mine.id },
        data: {
          bluetoothDeviceName: deviceName,
          ...(deviceId ? { bluetoothDeviceId: deviceId } : {}),
          config: nextCfg as object,
        },
      });
    } else {
      await prisma.printer.create({
        data: {
          businessId: session.businessId,
          name: "Default Printer",
          type: "THERMAL_80MM",
          isDefault: true,
          bluetoothDeviceName: deviceName,
          ...(deviceId ? { bluetoothDeviceId: deviceId } : {}),
          config: nextCfg as object,
        },
      });
    }

    return NextResponse.json({ allowed: true });
  } catch (err) {
    if (err instanceof UnauthenticatedError) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    console.error("[printer lock]", err);
    return NextResponse.json({ allowed: true });
  }
}
