"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { archiveEvent, createIncident, createMaintenance, deleteIncidentUpdate, deleteMaintenanceUpdate, editIncident, editIncidentUpdate, editMaintenance, editMaintenanceUpdate, updateIncident, updateMaintenance } from "@/modules/admin/actions";
import { INITIAL_EVENT_ACTION_STATE, type EventActionState } from "@/modules/admin/event-validation";
import { LocalDateTimeField, RichTextField } from "./_event-fields";
import { DialogForm } from "./_dialog-form";
import { ConfirmDelete } from "./_confirm-delete";
import { AutoSlugFields } from "./_slug-fields";
import styles from "./admin.module.css";

type ServiceOption = { id: string; nameEn: string; categoryId: string; categoryNameEn: string };
type IncidentStatus = "investigating" | "identified" | "monitoring" | "resolved";
type MaintenanceStatus = "scheduled" | "in_progress" | "completed" | "cancelled";
type IncidentItem = {
  id: string; slug: string; titleEn: string; titleIt: string; descriptionEn: string; descriptionIt: string;
  status: IncidentStatus; startedAt: string; resolvedAt: string | null; isPublished: boolean;
  serviceIds: string[]; uptimeServiceIds: string[]; updates: IncidentUpdateItem[];
};
type IncidentUpdateItem = {
  id: string; status: IncidentStatus; messageEn: string; messageIt: string;
  effectiveAt: string; publishedAt: string | null;
};
type MaintenanceItem = {
  id: string; slug: string; titleEn: string; titleIt: string; descriptionEn: string; descriptionIt: string;
  status: MaintenanceStatus; scheduledStartAt: string; scheduledEndAt: string; actualStartAt: string | null; actualEndAt: string | null;
  isPublished: boolean; serviceIds: string[]; uptimeServiceIds: string[]; updates: MaintenanceUpdateItem[];
};
type MaintenanceUpdateItem = {
  id: string; status: MaintenanceStatus; messageEn: string; messageIt: string;
  effectiveAt: string; publishedAt: string | null;
};

function stateValue(state: EventActionState, key: string, fallback = "") {
  const value = state.values?.[key];
  return typeof value === "string" ? value : fallback;
}

function stateValues(state: EventActionState, key: string, fallback: string[]) {
  const value = state.values?.[key];
  return Array.isArray(value) ? value : typeof value === "string" ? [value] : fallback;
}

function FormStatus({ state }: { state: EventActionState }) {
  if (state.status === "idle") return null;
  return <p className={state.status === "error" ? styles.inlineError : styles.inlineSuccess} role={state.status === "error" ? "alert" : "status"}>{state.message}</p>;
}

function CategorySelection({ categoryName, checked, indeterminate, onChange }: { categoryName: string; checked: boolean; indeterminate: boolean; onChange: (checked: boolean) => void }) {
  const checkbox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (checkbox.current) checkbox.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return <label className={styles.categoryChoice}>
    <input
      ref={checkbox}
      type="checkbox"
      checked={checked}
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={`Select all services in ${categoryName}`}
      onChange={(event) => onChange(event.currentTarget.checked)}
    />
    <span>Select category</span>
  </label>;
}

function ServiceFields({ services, selected, uptimeSelected, defaultAffectsUptime = false }: { services: ServiceOption[]; selected: string[]; uptimeSelected: string[]; defaultAffectsUptime?: boolean }) {
  const [selectedIds, setSelectedIds] = useState(() => new Set(selected));
  const [uptimeIds, setUptimeIds] = useState(() => new Set(uptimeSelected));
  const groupedServices = Array.from(services.reduce((groups, service) => {
    const group = groups.get(service.categoryId);
    if (group) group.services.push(service);
    else groups.set(service.categoryId, { id: service.categoryId, nameEn: service.categoryNameEn, services: [service] });
    return groups;
  }, new Map<string, { id: string; nameEn: string; services: ServiceOption[] }>()).values());
  const toggleService = (serviceId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(serviceId); else next.delete(serviceId);
      return next;
    });
    setUptimeIds((current) => {
      const next = new Set(current);
      if (!checked) next.delete(serviceId);
      else if (defaultAffectsUptime) next.add(serviceId);
      return next;
    });
  };
  const toggleCategory = (categoryServices: ServiceOption[], checked: boolean) => {
    const categoryServiceIds = categoryServices.map((service) => service.id);
    const newlySelectedIds = checked ? categoryServiceIds.filter((serviceId) => !selectedIds.has(serviceId)) : [];
    setSelectedIds((current) => {
      const next = new Set(current);
      categoryServiceIds.forEach((serviceId) => checked ? next.add(serviceId) : next.delete(serviceId));
      return next;
    });
    setUptimeIds((current) => {
      const next = new Set(current);
      if (!checked) categoryServiceIds.forEach((serviceId) => next.delete(serviceId));
      else if (defaultAffectsUptime) newlySelectedIds.forEach((serviceId) => next.add(serviceId));
      return next;
    });
  };
  const toggleUptime = (serviceId: string, checked: boolean) => setUptimeIds((current) => {
    const next = new Set(current);
    if (checked) next.add(serviceId); else next.delete(serviceId);
    return next;
  });

  return <fieldset className={`${styles.field} ${styles.full}`}>
    <legend>Affected services</legend>
    <span className={styles.fieldHint}>Choose each affected service and whether this event counts as downtime for that service.</span>
    <div className={styles.serviceCategoryGroups}>{groupedServices.map((category) => {
      const selectedCount = category.services.filter((service) => selectedIds.has(service.id)).length;
      const allSelected = selectedCount === category.services.length;
      return <section className={styles.serviceCategory} key={category.id}>
        <div className={styles.serviceCategoryHeader}>
          <div><h3>{category.nameEn}</h3><small>{selectedCount} of {category.services.length} selected</small></div>
          <CategorySelection categoryName={category.nameEn} checked={allSelected} indeterminate={selectedCount > 0 && !allSelected} onChange={(checked) => toggleCategory(category.services, checked)} />
        </div>
        <div className={styles.serviceChecks}>{category.services.map((service) => {
          const isSelected = selectedIds.has(service.id);
          return <div className={styles.serviceCheck} data-selected={isSelected || undefined} key={service.id}>
            <label className={styles.serviceName}><input type="checkbox" name="serviceIds" value={service.id} checked={isSelected} onChange={(event) => toggleService(service.id, event.target.checked)} /><span>{service.nameEn}</span></label>
            <label className={styles.downtimeChoice}><input type="checkbox" name="uptimeServiceIds" value={service.id} checked={isSelected && uptimeIds.has(service.id)} disabled={!isSelected} aria-label={`Count ${service.nameEn} as downtime`} onChange={(event) => toggleUptime(service.id, event.target.checked)} /><span>Downtime</span></label>
          </div>;
        })}</div>
      </section>;
    })}</div>
  </fieldset>;
}

function IncidentForm({ item, services, onSuccess }: { item?: IncidentItem; services: ServiceOption[]; onSuccess?: () => void }) {
  const action = item ? editIncident : createIncident;
  const [state, formAction, pending] = useActionState(action, INITIAL_EVENT_ACTION_STATE);
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  const selected = stateValues(state, "serviceIds", item?.serviceIds ?? []);
  const uptimeSelected = stateValues(state, "uptimeServiceIds", item?.uptimeServiceIds ?? []);
  return <form action={formAction} className={styles.form}>
    {item && <input type="hidden" name="id" value={item.id} />}
    <AutoSlugFields
      sourceLabel="English title"
      sourceName="titleEn"
      sourceDefaultValue={stateValue(state, "titleEn", item?.titleEn)}
      slugDefaultValue={stateValue(state, "slug", item?.slug)}
      slugPlaceholder="api-connectivity-issue"
      afterSource={<label className={styles.field}>Italian title<input name="titleIt" required defaultValue={stateValue(state, "titleIt", item?.titleIt)} /></label>}
      beforeSlug={<label className={styles.field}>Status<select name="status" defaultValue={stateValue(state, "status", item?.status ?? "investigating")}><option value="investigating">Investigating</option><option value="identified">Identified</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option></select>{item?.isPublished && <span className={styles.fieldHint}>Manual failover only: this changes the current public status without adding a timeline update or notifying subscribers.</span>}</label>}
    />
    <RichTextField label="English description" name="descriptionEn" defaultValue={stateValue(state, "descriptionEn", item?.descriptionEn)} />
    <RichTextField label="Italian description" name="descriptionIt" defaultValue={stateValue(state, "descriptionIt", item?.descriptionIt)} />
    <LocalDateTimeField label="Started at" name="startedAt" required defaultValue={stateValue(state, "startedAt", item?.startedAt)} />
    <LocalDateTimeField label="Resolved at (optional)" name="resolvedAt" defaultValue={stateValue(state, "resolvedAt", item?.resolvedAt ?? "")} />
    <ServiceFields services={services} selected={selected} uptimeSelected={uptimeSelected} defaultAffectsUptime />
    {!item?.isPublished && <><label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="publish" defaultChecked={stateValue(state, "publish") === "on"} />Publish now</label><label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="notifySubscribers" defaultChecked={state.values ? stateValue(state, "notifySubscribers") === "on" : true} />Notify subscribers when publishing</label></>}
    <FormStatus state={state} /><button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Saving…" : item ? "Save incident" : "Create incident"}</button>
  </form>;
}

function IncidentUpdateForm({ item, onSuccess }: { item: IncidentItem; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(updateIncident, INITIAL_EVENT_ACTION_STATE);
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  return <form action={formAction} className={styles.form}>
    <input type="hidden" name="id" value={item.id} />
    <label className={styles.field}>New status<select name="status" defaultValue={stateValue(state, "status", item.status)}><option value="investigating">Investigating</option><option value="identified">Identified</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option></select></label>
    <LocalDateTimeField label="Update date and time" name="effectiveAt" required defaultValue={stateValue(state, "effectiveAt", new Date().toISOString())} />
    <LocalDateTimeField label="Resolved at (when resolving)" name="resolvedAt" defaultValue={stateValue(state, "resolvedAt", item.resolvedAt ?? "")} />
    <RichTextField label="English update" name="messageEn" required defaultValue={stateValue(state, "messageEn")} />
    <RichTextField label="Italian update" name="messageIt" required defaultValue={stateValue(state, "messageIt")} />
    {!item.isPublished && <label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="publish" defaultChecked={stateValue(state, "publish") === "on"} />Publish incident</label>}
    <label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="notifySubscribers" defaultChecked={state.values ? stateValue(state, "notifySubscribers") === "on" : true} />Notify subscribers</label>
    <FormStatus state={state} /><button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Publishing…" : "Add timeline update"}</button>
  </form>;
}

function IncidentUpdateEditForm({ incident, update, onSuccess }: { incident: IncidentItem; update: IncidentUpdateItem; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(editIncidentUpdate, INITIAL_EVENT_ACTION_STATE);
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  return <form action={formAction} className={`${styles.form} ${styles.updateEditForm}`}>
    <input type="hidden" name="incidentId" value={incident.id} />
    <input type="hidden" name="updateId" value={update.id} />
    <label className={styles.field}>Status<select name="status" defaultValue={stateValue(state, "status", update.status)}><option value="investigating">Investigating</option><option value="identified">Identified</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option></select></label>
    <LocalDateTimeField label="Update date and time" name="effectiveAt" required defaultValue={stateValue(state, "effectiveAt", update.effectiveAt)} />
    <RichTextField label="English update" name="messageEn" required defaultValue={stateValue(state, "messageEn", update.messageEn)} />
    <RichTextField label="Italian update" name="messageIt" required defaultValue={stateValue(state, "messageIt", update.messageIt)} />
    <p className={`${styles.fieldHint} ${styles.full}`}>Corrections are not sent to subscribers. Edit the incident separately if its current status or resolution time also needs to change.</p>
    <FormStatus state={state} />
    <button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Saving…" : "Save timeline update"}</button>
  </form>;
}

function IncidentUpdateRow({ incident, update, onSuccess }: { incident: IncidentItem; update: IncidentUpdateItem; onSuccess?: () => void }) {
  const [editing, setEditing] = useState(false);
  return <div className={styles.updateRow}>
    <div className={styles.updateSummary}>
      <strong>{update.status}</strong>
      <small><LocalTime value={update.effectiveAt} /> · {update.publishedAt ? "Published" : "Draft"}</small>
    </div>
    <div className={styles.rowActions}>
      <button type="button" className={styles.secondaryButton} aria-expanded={editing} onClick={() => setEditing((current) => !current)}>{editing ? "Cancel edit" : "Edit"}</button>
      <ConfirmDelete
        deleteAction={deleteIncidentUpdate}
        fields={[{ name: "incidentId", value: incident.id }, { name: "updateId", value: update.id }]}
        subject="timeline update"
        message="This update will be permanently removed from the public incident timeline. Subscribers will not be notified."
      />
    </div>
    {editing && <IncidentUpdateEditForm incident={incident} update={update} onSuccess={onSuccess} />}
  </div>;
}

function IncidentUpdateManager({ item, onSuccess }: { item: IncidentItem; onSuccess?: () => void }) {
  return <div>
    <p className={styles.panelIntro}>Edit or permanently remove individual entries from this incident’s public timeline.</p>
    <div className={styles.updateList}>{item.updates.map((update) => <IncidentUpdateRow key={update.id} incident={item} update={update} onSuccess={onSuccess} />)}</div>
  </div>;
}

function LocalTime({ value }: { value: string }) {
  const mounted = useSyncExternalStore(() => () => undefined, () => true, () => false);
  return <time dateTime={value}>{mounted ? new Date(value).toLocaleString() : value}</time>;
}

export function IncidentAdmin({ services, current, resolved }: { services: ServiceOption[]; current: IncidentItem[]; resolved: IncidentItem[] }) {
  return <>
    <div className={styles.pageActions}><DialogForm button="Add incident" title="Add incident">{(close) => <IncidentForm services={services} onSuccess={close} />}</DialogForm></div>
    <EventSection title="Current incidents" empty="No current incidents." items={current} render={(item) => <IncidentRow key={item.id} item={item} services={services} />} />
    <EventSection title="Resolved incidents" empty="No resolved incidents." items={resolved} render={(item) => <IncidentRow key={item.id} item={item} services={services} />} />
  </>;
}

function IncidentRow({ item, services }: { item: IncidentItem; services: ServiceOption[] }) {
  return <div className={`${styles.row} ${styles.eventRow}`}><div><strong>{item.titleEn}</strong><small>{item.status} · {item.isPublished ? "Published" : "Draft"} · <LocalTime value={item.startedAt} /> · {item.updates.length} updates</small></div><div className={styles.rowActions}>
    <DialogForm button="Edit" title={`Edit ${item.titleEn}`}>{(close) => <IncidentForm item={item} services={services} onSuccess={close} />}</DialogForm>
    <DialogForm button="Add update" title={`Update ${item.titleEn}`}>{(close) => <IncidentUpdateForm item={item} onSuccess={close} />}</DialogForm>
    {item.updates.length > 0 && <DialogForm button="Manage updates" title={`Timeline updates for ${item.titleEn}`}>{(close) => <IncidentUpdateManager item={item} onSuccess={close} />}</DialogForm>}
    <ConfirmDelete deleteAction={archiveEvent} fields={[{ name: "id", value: item.id }, { name: "type", value: "incident" }]} subject={item.titleEn} message="This incident will be removed from the admin and public dashboards." />
  </div></div>;
}

function MaintenanceForm({ item, services, defaultAffectsUptime, onSuccess }: { item?: MaintenanceItem; services: ServiceOption[]; defaultAffectsUptime: boolean; onSuccess?: () => void }) {
  const action = item ? editMaintenance : createMaintenance;
  const [state, formAction, pending] = useActionState(action, INITIAL_EVENT_ACTION_STATE);
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  const selected = stateValues(state, "serviceIds", item?.serviceIds ?? []);
  const uptimeSelected = stateValues(state, "uptimeServiceIds", item?.uptimeServiceIds ?? []);
  return <form action={formAction} className={styles.form}>
    {item && <input type="hidden" name="id" value={item.id} />}
    <AutoSlugFields
      sourceLabel="English title"
      sourceName="titleEn"
      sourceDefaultValue={stateValue(state, "titleEn", item?.titleEn)}
      slugDefaultValue={stateValue(state, "slug", item?.slug)}
      slugPlaceholder="database-capacity-upgrade"
      afterSource={<label className={styles.field}>Italian title<input name="titleIt" required defaultValue={stateValue(state, "titleIt", item?.titleIt)} /></label>}
      beforeSlug={<label className={styles.field}>Status{item?.isPublished && <input type="hidden" name="status" value={item.status} />}<select name={item?.isPublished ? undefined : "status"} disabled={item?.isPublished} defaultValue={stateValue(state, "status", item?.status ?? "scheduled")}><option value="scheduled">Scheduled</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>{item?.isPublished && <span className={styles.fieldHint}>Use Update status to change the public status and notify subscribers.</span>}</label>}
    />
    <RichTextField label="English description" name="descriptionEn" defaultValue={stateValue(state, "descriptionEn", item?.descriptionEn)} /><RichTextField label="Italian description" name="descriptionIt" defaultValue={stateValue(state, "descriptionIt", item?.descriptionIt)} />
    <LocalDateTimeField label="Scheduled start" name="scheduledStartAt" required defaultValue={stateValue(state, "scheduledStartAt", item?.scheduledStartAt)} /><LocalDateTimeField label="Scheduled end" name="scheduledEndAt" required defaultValue={stateValue(state, "scheduledEndAt", item?.scheduledEndAt)} />
    <LocalDateTimeField label="Actual start (optional)" name="actualStartAt" defaultValue={stateValue(state, "actualStartAt", item?.actualStartAt ?? "")} /><LocalDateTimeField label="Actual end (optional)" name="actualEndAt" defaultValue={stateValue(state, "actualEndAt", item?.actualEndAt ?? "")} />
    <ServiceFields services={services} selected={selected} uptimeSelected={uptimeSelected} defaultAffectsUptime={defaultAffectsUptime} />
    {!item?.isPublished && <><label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="publish" defaultChecked={stateValue(state, "publish") === "on"} />Publish now</label><label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="notifySubscribers" defaultChecked={state.values ? stateValue(state, "notifySubscribers") === "on" : true} />Notify subscribers when publishing</label></>}
    <FormStatus state={state} /><button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Saving…" : item ? "Save maintenance" : "Create maintenance"}</button>
  </form>;
}

function MaintenanceUpdateFields({ item, state, defaultStatus, defaultScope, effectiveAt }: {
  item: MaintenanceItem;
  state: EventActionState;
  defaultStatus: MaintenanceStatus;
  defaultScope: "current" | "timeline";
  effectiveAt: string;
}) {
  const [status, setStatus] = useState(() => stateValue(state, "status", defaultStatus) as MaintenanceStatus);
  const [scope, setScope] = useState(() => stateValue(state, "statusScope", defaultScope));
  return <>
    <label className={styles.field}>Status<select name="status" value={status} onChange={(event) => setStatus(event.currentTarget.value as MaintenanceStatus)}>
      <option value="scheduled">Scheduled</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
    </select></label>
    <label className={styles.field}>Apply status to<select name="statusScope" value={scope} onChange={(event) => setScope(event.currentTarget.value === "current" ? "current" : "timeline")}>
      <option value="current">Maintenance and timeline entry</option><option value="timeline">Timeline entry only</option>
    </select></label>
    <LocalDateTimeField label="Update date and time" name="effectiveAt" required defaultValue={stateValue(state, "effectiveAt", effectiveAt)} />
    {scope === "current" && <>
      <LocalDateTimeField label="Actual start" name="actualStartAt" required={status === "in_progress" || status === "completed"} defaultValue={stateValue(state, "actualStartAt", item.actualStartAt ?? "")} />
      <LocalDateTimeField label="Actual end" name="actualEndAt" required={status === "completed"} defaultValue={stateValue(state, "actualEndAt", item.actualEndAt ?? "")} />
    </>}
  </>;
}

function MaintenanceUpdateForm({ item, onSuccess }: { item: MaintenanceItem; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(updateMaintenance, INITIAL_EVENT_ACTION_STATE);
  const [effectiveAt] = useState(() => new Date().toISOString());
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  return <form key={state.submissionId} action={formAction} className={styles.form}><input type="hidden" name="id" value={item.id} />
    <MaintenanceUpdateFields item={item} state={state} defaultStatus={item.status} defaultScope="current" effectiveAt={effectiveAt} />
    <RichTextField label="English update" name="messageEn" required defaultValue={stateValue(state, "messageEn")} />
    <RichTextField label="Italian update" name="messageIt" required defaultValue={stateValue(state, "messageIt")} />
    {!item.isPublished && <label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="publish" defaultChecked={stateValue(state, "publish") === "on"} />Publish maintenance</label>}
    <label className={`${styles.check} ${styles.full}`}><input type="checkbox" name="notifySubscribers" defaultChecked={state.values ? stateValue(state, "notifySubscribers") === "on" : true} />Notify subscribers</label>
    <FormStatus state={state} /><button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Saving…" : "Update status"}</button>
  </form>;
}

export function MaintenanceAdmin({ services, current, past, defaultAffectsUptime }: { services: ServiceOption[]; current: MaintenanceItem[]; past: MaintenanceItem[]; defaultAffectsUptime: boolean }) {
  return <><div className={styles.pageActions}><DialogForm button="Add maintenance" title="Add maintenance">{(close) => <MaintenanceForm services={services} defaultAffectsUptime={defaultAffectsUptime} onSuccess={close} />}</DialogForm></div>
    <EventSection title="Current and upcoming" empty="No current or upcoming maintenance." items={current} render={(item) => <MaintenanceRow key={item.id} item={item} services={services} defaultAffectsUptime={defaultAffectsUptime} />} />
    <EventSection title="Past maintenance" empty="No past maintenance." items={past} render={(item) => <MaintenanceRow key={item.id} item={item} services={services} defaultAffectsUptime={defaultAffectsUptime} />} />
  </>;
}

function MaintenanceUpdateEditForm({ maintenance, update, onSuccess }: { maintenance: MaintenanceItem; update: MaintenanceUpdateItem; onSuccess?: () => void }) {
  const [state, formAction, pending] = useActionState(editMaintenanceUpdate, INITIAL_EVENT_ACTION_STATE);
  useEffect(() => { if (state.status === "success") onSuccess?.(); }, [onSuccess, state.submissionId, state.status]);
  return <form key={state.submissionId} action={formAction} className={`${styles.form} ${styles.updateEditForm}`}>
    <input type="hidden" name="maintenanceId" value={maintenance.id} />
    <input type="hidden" name="updateId" value={update.id} />
    <MaintenanceUpdateFields item={maintenance} state={state} defaultStatus={update.status} defaultScope="timeline" effectiveAt={update.effectiveAt} />
    <RichTextField label="English update" name="messageEn" required defaultValue={stateValue(state, "messageEn", update.messageEn)} />
    <RichTextField label="Italian update" name="messageIt" required defaultValue={stateValue(state, "messageIt", update.messageIt)} />
    <p className={`${styles.fieldHint} ${styles.full}`}>Saving a correction skips subscriber notifications.</p>
    <FormStatus state={state} />
    <button className={`${styles.button} ${styles.full}`} disabled={pending}>{pending ? "Saving…" : "Save timeline update"}</button>
  </form>;
}

function MaintenanceUpdateRow({ maintenance, update, onSuccess }: { maintenance: MaintenanceItem; update: MaintenanceUpdateItem; onSuccess?: () => void }) {
  const [editing, setEditing] = useState(false);
  return <div className={styles.updateRow}>
    <div className={styles.updateSummary}>
      <strong>{update.status}</strong>
      <small><LocalTime value={update.effectiveAt} /> · {update.publishedAt ? "Published" : "Draft"}</small>
    </div>
    <div className={styles.rowActions}>
      <button type="button" className={styles.secondaryButton} aria-expanded={editing} onClick={() => setEditing((current) => !current)}>{editing ? "Cancel edit" : "Edit"}</button>
      <ConfirmDelete
        deleteAction={deleteMaintenanceUpdate}
        fields={[{ name: "maintenanceId", value: maintenance.id }, { name: "updateId", value: update.id }]}
        subject="timeline update"
        message="This permanently removes the timeline entry. The maintenance keeps its current status."
      />
    </div>
    {editing && <MaintenanceUpdateEditForm maintenance={maintenance} update={update} onSuccess={onSuccess} />}
  </div>;
}

function MaintenanceUpdateManager({ item, onSuccess }: { item: MaintenanceItem; onSuccess?: () => void }) {
  return <div>
    <p className={styles.panelIntro}>Edit or delete entries from this maintenance’s timeline.</p>
    <div className={styles.updateList}>{item.updates.map((update) => <MaintenanceUpdateRow key={update.id} maintenance={item} update={update} onSuccess={onSuccess} />)}</div>
  </div>;
}

function MaintenanceRow({ item, services, defaultAffectsUptime }: { item: MaintenanceItem; services: ServiceOption[]; defaultAffectsUptime: boolean }) {
  return <div className={`${styles.row} ${styles.eventRow}`}><div><strong>{item.titleEn}</strong><small>{item.status} · {item.isPublished ? "Published" : "Draft"} · <LocalTime value={item.scheduledStartAt} /> · {item.updates.length} updates</small></div><div className={styles.rowActions}>
    <DialogForm button="Edit" title={`Edit ${item.titleEn}`}>{(close) => <MaintenanceForm item={item} services={services} defaultAffectsUptime={defaultAffectsUptime} onSuccess={close} />}</DialogForm>
    <DialogForm button="Update status" title={`Update ${item.titleEn}`}>{(close) => <MaintenanceUpdateForm item={item} onSuccess={close} />}</DialogForm>
    {item.updates.length > 0 && <DialogForm button="Manage updates" title={`Timeline updates for ${item.titleEn}`}>{(close) => <MaintenanceUpdateManager item={item} onSuccess={close} />}</DialogForm>}
    <ConfirmDelete deleteAction={archiveEvent} fields={[{ name: "id", value: item.id }, { name: "type", value: "maintenance" }]} subject={item.titleEn} message="This maintenance event will be removed from the admin and public dashboards." />
  </div></div>;
}

function EventSection<T>({ title, empty, items, render }: { title: string; empty: string; items: T[]; render: (item: T) => React.ReactNode }) {
  return <section className={styles.panel}><h2>{title}</h2>{items.length ? <div className={styles.list}>{items.map(render)}</div> : <div className={styles.empty}>{empty}</div>}</section>;
}
