import 'reflect-metadata';
import { ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUserContext } from '@grant-ledger/shared';
import { ROLES_KEY } from '../auth/auth.decorators';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';

const adminActor: AuthUserContext = {
  user_id: '00000000-0000-4000-8000-000000000001',
  tenant_id: '00000000-0000-4000-8000-000000000010',
  email: 'admin@grantledger.local',
  role: 'ADM',
  org_type: 'PLATFORM',
  mfa_verified: false,
};

function createService(options?: {
  workspace?: { id: string; legal_name: string; org_type: string };
  verification?: { valid: boolean; checkedCount: number; brokenAtSeqNo?: number; reason?: string };
}) {
  const executeTakeFirst = vi.fn().mockResolvedValue(options?.workspace);
  const where = vi.fn().mockReturnValue({ executeTakeFirst });
  const select = vi.fn().mockReturnValue({ where });
  const selectFrom = vi.fn().mockReturnValue({ select });
  const tx = { selectFrom };

  const tenantContext = {
    withPlatformContext: vi.fn(
      async (_actor: AuthUserContext, callback: (txArg: unknown) => Promise<unknown>) =>
        callback(tx),
    ),
  };
  const auditVerifier = {
    verifyTenantChain: vi.fn().mockResolvedValue(
      options?.verification ?? {
        valid: true,
        checkedCount: 4,
      },
    ),
  };

  const service = new PlatformAdminService(
    tenantContext as never,
    {} as never,
    auditVerifier as never,
    {} as never,
    {} as never,
    {} as never,
  );

  return { service, tenantContext, auditVerifier };
}

describe('PlatformAdminController & PlatformAdminService', () => {
  it('restricts PlatformAdminController endpoints to ADM', () => {
    expect(Reflect.getMetadata(ROLES_KEY, PlatformAdminController)).toEqual(['ADM']);
  });

  it('rejects non-platform-admin actors when verifying audit chains', async () => {
    const { service } = createService();
    const startupActor: AuthUserContext = {
      ...adminActor,
      role: 'FDR',
      org_type: 'STARTUP',
    };

    await expect(
      service.verifyAuditChain(startupActor, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects invalid UUIDs before querying the database', async () => {
    const { service, tenantContext } = createService();

    await expect(service.verifyAuditChain(adminActor, 'not-a-uuid')).rejects.toThrow(
      BadRequestException,
    );
    expect(tenantContext.withPlatformContext).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the target workspace does not exist', async () => {
    const { service } = createService({ workspace: undefined });

    await expect(
      service.verifyAuditChain(adminActor, '11111111-1111-4111-8111-111111111111'),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns workspace metadata and cryptographic verification status', async () => {
    const workspaceId = '11111111-1111-4111-8111-111111111111';
    const { service, auditVerifier } = createService({
      workspace: { id: workspaceId, legal_name: 'Acme Bio Inc.', org_type: 'STARTUP' },
      verification: { valid: true, checkedCount: 7 },
    });

    const result = await service.verifyAuditChain(adminActor, workspaceId);

    expect(auditVerifier.verifyTenantChain).toHaveBeenCalledWith(expect.anything(), workspaceId);
    expect(result).toEqual({
      workspace_id: workspaceId,
      legal_name: 'Acme Bio Inc.',
      org_type: 'STARTUP',
      valid: true,
      checkedCount: 7,
    });
  });
});
