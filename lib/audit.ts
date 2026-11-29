import 'server-only';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';

export interface AuditLogParams {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  reason?: string | null;
  details?: Record<string, any>;
}

export async function logAuditEvent(params: AuditLogParams): Promise<void> {
  try {
    const supabase = createSupabaseServiceClient();
    await supabase.from('audit_logs').insert({
      actor_id: params.actorId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId || null,
      reason: params.reason || null,
      details: params.details || {},
    });
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}
