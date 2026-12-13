import { Trash2 } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getEnv } from "@/lib/config/env";
import { getIntegrationStatuses, getOrgSettings } from "@/lib/services/settings";
import { listMembers } from "@/lib/services/accounts";
import { ROLES, optionLabel } from "@/lib/domain/constants";
import { formatDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { ActionForm } from "@/components/forms/action-form";
import { AddExistingMemberForm, AddMemberForm, OrgSettingsForm, ProfileForm, RoleSelect } from "./settings-forms";
import { addExistingMemberAction, addMemberAction, changeRoleAction, removeMemberAction, saveOrgSettingsAction, saveProfileAction } from "./actions";

export const metadata = { title: "Settings" };

const STATUS_TONE = { connected: "green", configured: "blue", not_configured: "neutral", planned: "slate" } as const;
const STATUS_LABEL = { connected: "Connected", configured: "Credentials present", not_configured: "Not configured", planned: "Planned" } as const;

export default async function SettingsPage() {
  const ctx = await requireAuth();
  const env = getEnv();
  const [settings, members] = await Promise.all([getOrgSettings(ctx), listMembers(ctx)]);
  const integrations = getIntegrationStatuses(env.databaseMode);
  const manageMembers = can(ctx.role, "members.manage");

  return (
    <div>
      <PageHeader eyebrow="Administration" title="Settings" description="Organization, people and permissions, and the status of external integrations." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Organization" description={`Slug: ${settings.slug}`} />
          <CardBody><OrgSettingsForm action={saveOrgSettingsAction} initial={settings} readOnly={!can(ctx.role, "settings.manage")} /></CardBody>
        </Card>
        <Card>
          <CardHeader title="Your profile" description={`Role in ${ctx.orgName}: ${optionLabel(ROLES, ctx.role)}`} />
          <CardBody><ProfileForm action={saveProfileAction} fullName={ctx.fullName} email={ctx.email} /></CardBody>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Members & roles" description="Permissions are enforced by row-level security in the database, not only in the interface." />
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{m.fullName ?? m.email}{m.userId === ctx.userId ? <span className="ml-2 text-xs text-ink-subtle">(you)</span> : null}</p>
                <p className="truncate text-xs text-ink-subtle">{m.email} · joined {formatDate(m.joinedAt)}</p>
              </div>
              {manageMembers ? (
                <>
                  <RoleSelect action={changeRoleAction.bind(null, m.userId)} current={m.role} />
                  {m.userId !== ctx.userId ? (
                    <ActionForm action={removeMemberAction.bind(null, m.userId)} confirmMessage={`Remove ${m.email} from ${ctx.orgName}?`}>
                      <button type="submit" className="rounded p-1.5 text-ink-subtle hover:text-danger" aria-label={`Remove ${m.email}`}><Trash2 className="size-4" /></button>
                    </ActionForm>
                  ) : <span className="w-7" />}
                </>
              ) : <Badge tone="slate">{optionLabel(ROLES, m.role)}</Badge>}
            </li>
          ))}
        </ul>
        <CardBody className="border-t border-line">
          <div className="mb-4 grid gap-2 text-xs sm:grid-cols-4">
            {ROLES.map((r) => <div key={r.value} className="rounded-md border border-line p-2"><p className="font-medium text-ink">{r.label}</p><p className="text-ink-subtle">{r.description}</p></div>)}
          </div>
          {manageMembers ? (
            env.authMode === "local" ? (
              <>
                <p className="mb-3 text-sm font-medium text-ink">Add a member</p>
                <AddMemberForm action={addMemberAction} />
              </>
            ) : (
              <>
                <p className="mb-3 text-sm font-medium text-ink">Add an existing user</p>
                <AddExistingMemberForm action={addExistingMemberAction} />
              </>
            )
          ) : null}
        </CardBody>
      </Card>

      <Card className="mt-5" id="integrations">
        <CardHeader title="Integrations" description="Detected from server configuration. Only the presence of credentials is shown — never their values." />
        <ul className="divide-y divide-line">
          {integrations.map((i) => (
            <li key={i.provider} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">{i.label} <span className="text-xs text-ink-subtle">· {i.purpose}</span></p>
                <p className="text-xs text-ink-subtle">{i.detail}</p>
              </div>
              <Badge tone={STATUS_TONE[i.status]} dot>{STATUS_LABEL[i.status]}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
