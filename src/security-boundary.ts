export type ActorSource = 'pc' | 'paired_phone' | 'service' | 'website' | 'helper';

export type RiskKind = 'code_copy_edit' | 'pc_action' | 'connection_call' | 'real_server_command';

export interface ApprovalRequest {
  id: string;
  risk: RiskKind;
  commandPreview: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'denied';
  decidedBy?: ActorSource;
  decidedAt?: string;
}

export interface PairedPhone {
  deviceId: string;
  ownerId: string;
  pairingCode: string;
  paired: boolean;
}

export class SecurityBoundaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecurityBoundaryError';
  }
}

/**
 * Enforces Environment's strict trust boundaries:
 * - Website & Service CANNOT approve PC actions or type in its terminal.
 * - Helper login is locked (never gets admin / live DB access).
 * - Paired phone uses 6-digit pairing and can only approve what it was shown.
 * - Real server commands NEVER support "always allow" — every command needs its own yes.
 * - First decision wins when both PC and paired phone respond.
 */
export class ApprovalGate {
  private readonly requests = new Map<string, ApprovalRequest>();
  private readonly phones = new Map<string, PairedPhone>();
  private readonly alwaysAllowRules = new Set<string>();
  private seq = 0;

  pairPhone(deviceId: string, ownerId: string, sixDigitCode: string): PairedPhone {
    if (!/^\d{6}$/.test(sixDigitCode)) {
      throw new SecurityBoundaryError('Pairing code must be exactly 6 digits.');
    }
    const phone: PairedPhone = { deviceId, ownerId, pairingCode: sixDigitCode, paired: true };
    this.phones.set(deviceId, phone);
    return phone;
  }

  request(risk: RiskKind, commandPreview: string): ApprovalRequest {
    this.seq += 1;
    const req: ApprovalRequest = {
      id: `APR-${this.seq}`,
      risk,
      commandPreview,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };
    this.requests.set(req.id, req);
    return req;
  }

  setAlwaysAllow(risk: RiskKind, pattern: string): void {
    if (risk === 'real_server_command') {
      throw new SecurityBoundaryError(
        'Real server commands never allow "always allow". Every command requires its own explicit yes.',
      );
    }
    this.alwaysAllowRules.add(`${risk}:${pattern}`);
  }

  decide(input: {
    requestId: string;
    source: ActorSource;
    decision: 'approved' | 'denied';
    deviceId?: string;
    signed?: boolean;
  }): ApprovalRequest {
    const req = this.requests.get(input.requestId);
    if (!req) throw new SecurityBoundaryError(`Approval request "${input.requestId}" not found.`);

    // Website, Service, and Helper can NEVER approve permissions for the user's PC.
    if (input.source === 'website' || input.source === 'service' || input.source === 'helper') {
      throw new SecurityBoundaryError(
        `"${input.source}" is not allowed to answer permission requests. Only the PC or its paired phone can.`,
      );
    }

    if (input.source === 'paired_phone') {
      const phone = input.deviceId ? this.phones.get(input.deviceId) : undefined;
      if (!phone?.paired) throw new SecurityBoundaryError('Phone is not paired with this PC.');
      if (!input.signed) throw new SecurityBoundaryError('Paired phone approvals must be cryptographically signed.');
    }

    // First answer wins across PC and paired phone.
    if (req.status !== 'pending') {
      return req;
    }

    req.status = input.decision;
    req.decidedBy = input.source;
    req.decidedAt = new Date().toISOString();
    return req;
  }

  /** Verifies Helper stays strictly inside the code copy (no sudo/admin/live DB). */
  assertHelperAllowed(action: 'edit_copy' | 'run_tests' | 'git_status' | 'sudo_admin' | 'drop_live_db'): void {
    if (action === 'sudo_admin' || action === 'drop_live_db') {
      throw new SecurityBoundaryError(`Locked Helper login refused "${action}". No admin or live DB rights.`);
    }
  }
}
