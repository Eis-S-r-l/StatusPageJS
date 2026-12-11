import { loadEventFormData, loadMaintenances } from "@/modules/admin/data";
import { requireAdmin } from "@/modules/auth/guard";
import { Notice, PageHeader, Unavailable } from "../_components";
import { MaintenanceAdmin } from "../_event-admin";

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  await requireAdmin();
  const [formData, records, params] = await Promise.all([loadEventFormData(), loadMaintenances(), searchParams]);
  if (!formData.available) return <><PageHeader title="Maintenance" description="Plan and record maintenance windows." /><Unavailable message={formData.message} /></>;
  if (!records.available) return <><PageHeader title="Maintenance" description="Plan and record maintenance windows." /><Unavailable message={records.message} /></>;

  const items = records.data.map((item) => ({
    ...item,
    statusEffectiveAt: item.statusEffectiveAt.toISOString(),
    scheduledStartAt: item.scheduledStartAt.toISOString(),
    scheduledEndAt: item.scheduledEndAt.toISOString(),
    actualStartAt: item.actualStartAt?.toISOString() ?? null,
    actualEndAt: item.actualEndAt?.toISOString() ?? null,
    publishedAt: item.publishedAt?.toISOString() ?? null,
    archivedAt: item.archivedAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    updates: item.updates.map((update) => ({
      id: update.id,
      status: update.status,
      messageEn: update.messageEn,
      messageIt: update.messageIt,
      effectiveAt: update.effectiveAt.toISOString(),
      publishedAt: update.publishedAt?.toISOString() ?? null,
    })),
  }));
  const current = items.filter((item) => item.status === "scheduled" || item.status === "in_progress");
  const currentIds = new Set(current.map((item) => item.id));
  const past = items.filter((item) => !currentIds.has(item.id));
  return <>
    <PageHeader title="Maintenance" description="Plan windows, edit event details, and record actual timing separately. Scheduled dates may be in the future; actual dates may not." />
    <Notice {...params} />
    <MaintenanceAdmin services={formData.data.services} current={current} past={past} defaultAffectsUptime={formData.data.plannedMaintenanceAffectsUptime} />
  </>;
}
