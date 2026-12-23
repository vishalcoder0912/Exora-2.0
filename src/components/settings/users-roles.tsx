"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Eye, EyeOff, Plus, Trash2, UserRoundCog } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFilter,
} from "@/components/shared/data-table";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate, initials } from "@/lib/format";
import { createId, useApp } from "@/store/app-store";
import type { Department, TeamMember, TeamMemberAccess, TeamMemberStatus } from "@/types";

const DEPARTMENTS: (Department | "All Departments")[] = [
  "All Departments",
  "Engineering",
  "Sales",
  "Finance",
  "Human Resources",
  "Operations",
  "Marketing",
];

const ACCESS_LEVELS: TeamMemberAccess[] = ["Admin", "Manager", "Member"];
const MEMBER_STATUSES: TeamMemberStatus[] = ["Active", "Invited", "Disabled"];

function permissionsFor(level: TeamMemberAccess): string[] {
  if (level === "Admin") return ["Full access", "Approvals", "Manage users"];
  if (level === "Manager") return ["Team access", "Approvals", "Reports"];
  return ["Own records", "Reports"];
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function UsersRoles() {
  const { state, dispatch } = useApp();
  const members = state.teamMembers;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [access, setAccess] = useState<TeamMemberAccess>("Member");
  const [department, setDepartment] = useState<Department | "All Departments">("All Departments");
  const [status, setStatus] = useState<TeamMemberStatus>("Active");
  const [showPassword, setShowPassword] = useState(false);

  function resetForm() {
    setName("");
    setEmail("");
    setPassword("");
    setAccess("Member");
    setDepartment("All Departments");
    setStatus("Active");
    setShowPassword(false);
    setEditing(null);
  }

  function openAdd() {
    resetForm();
    setDialogOpen(true);
  }

  function openEdit(member: TeamMember) {
    setEditing(member);
    setName(member.name);
    setEmail(member.email);
    setPassword(member.password);
    setAccess(member.access);
    setDepartment(member.department);
    setStatus(member.status);
    setShowPassword(false);
    setDialogOpen(true);
  }

  function closeDialog(next: boolean) {
    if (!next) resetForm();
    setDialogOpen(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = password.trim();

    if (!trimmedName || !trimmedEmail || !trimmedPassword) {
      toast.error("Name, email, and password are required.");
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      toast.error("Enter a valid email address.");
      return;
    }
    if (trimmedPassword.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }

    const duplicate = members.find(
      (member) => member.email.toLowerCase() === trimmedEmail && member.id !== editing?.id,
    );
    if (duplicate) {
      toast.error("A team member with this email already exists.");
      return;
    }

    if (editing) {
      dispatch({
        type: "UPDATE_TEAM_MEMBER",
        id: editing.id,
        payload: {
          name: trimmedName,
          email: trimmedEmail,
          password: trimmedPassword,
          access,
          department,
          status,
        },
      });
      dispatch({
        type: "ADD_AUDIT_EVENT",
        payload: {
          id: createId("AUD"),
          activity: `Team member ${trimmedName} updated`,
          user: "Alex Morgan",
          department: "AI",
          entity: editing.id,
          timestamp: new Date().toISOString(),
          status: "Success",
          type: "Employee update",
          metadata: { result: `Access: ${access}, Status: ${status}` },
        },
      });
      toast.success("Team member updated", { description: `${trimmedName} (${trimmedEmail})` });
    } else {
      const member: TeamMember = {
        id: createId("USR"),
        name: trimmedName,
        email: trimmedEmail,
        password: trimmedPassword,
        access,
        department,
        status,
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "ADD_TEAM_MEMBER", payload: member });
      dispatch({
        type: "ADD_AUDIT_EVENT",
        payload: {
          id: createId("AUD"),
          activity: `Team member ${trimmedName} added`,
          user: "Alex Morgan",
          department: "AI",
          entity: member.id,
          timestamp: new Date().toISOString(),
          status: "Success",
          type: "Employee update",
          metadata: {
            requestedAction: "Create team member login",
            result: `Email ${trimmedEmail} with ${access} access`,
          },
        },
      });
      toast.success("Team member added", { description: `Login created for ${trimmedEmail}.` });
    }

    closeDialog(false);
  }

  function removeMember() {
    const member = members.find((item) => item.id === deleteId);
    if (!member) return;
    dispatch({ type: "REMOVE_TEAM_MEMBER", id: member.id });
    dispatch({
      type: "ADD_AUDIT_EVENT",
      payload: {
        id: createId("AUD"),
        activity: `Team member ${member.name} removed`,
        user: "Alex Morgan",
        department: "AI",
        entity: member.id,
        timestamp: new Date().toISOString(),
        status: "Success",
        type: "Employee update",
        metadata: { result: `Removed login for ${member.email}` },
      },
    });
    toast.success("Team member removed", { description: member.email });
    setDeleteId(null);
  }

  const columns = useMemo<DataTableColumn<TeamMember>[]>(
    () => [
      {
        key: "member",
        header: "Team member",
        sortValue: (row) => row.name,
        cell: (row) => (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="size-7">
              <AvatarFallback className="bg-primary/10 text-[10px] text-primary">
                {initials(row.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">{row.name}</p>
              <p className="truncate text-[11px] text-muted-foreground">{row.email}</p>
            </div>
          </div>
        ),
      },
      {
        key: "password",
        header: "Password",
        cell: (row) => {
          const isShown = Boolean(revealed[row.id]);
          return (
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-muted-foreground">
                {isShown ? row.password : "•".repeat(Math.min(10, Math.max(6, row.password.length)))}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                onClick={(e) => {
                  e.stopPropagation();
                  setRevealed((current) => ({ ...current, [row.id]: !current[row.id] }));
                }}
                aria-label={isShown ? "Hide password" : "Show password"}
                title={isShown ? "Hide password" : "Show password"}
              >
                {isShown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </Button>
            </div>
          );
        },
      },
      {
        key: "access",
        header: "Access",
        sortValue: (row) => row.access,
        cell: (row) => (
          <div className="space-y-1">
            <Badge variant="outline" className="border-primary/20 bg-primary/5 px-1.5 py-0 text-[10px] text-primary">
              {row.access}
            </Badge>
            <p className="text-[11px] text-muted-foreground">{row.department}</p>
          </div>
        ),
      },
      {
        key: "permissions",
        header: "Permissions",
        cell: (row) => (
          <div className="flex flex-wrap gap-1">
            {permissionsFor(row.access).map((permission) => (
              <Badge key={permission} variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
                {permission}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        key: "createdAt",
        header: "Added",
        sortValue: (row) => row.createdAt,
        cell: (row) => (
          <span className="text-xs tabular-nums text-muted-foreground">{formatDate(row.createdAt)}</span>
        ),
      },
      {
        key: "status",
        header: "Status",
        cell: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: "actions",
        header: "",
        cell: (row) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={(e) => {
                e.stopPropagation();
                openEdit(row);
              }}
              aria-label="Edit member"
              title="Edit member"
            >
              <UserRoundCog className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteId(row.id);
              }}
              aria-label="Remove member"
              title="Remove member"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ),
        className: "w-20",
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [revealed],
  );

  const filters = useMemo<DataTableFilter<TeamMember>[]>(
    () => [
      {
        key: "department",
        label: "departments",
        options: DEPARTMENTS.map((value) => ({ label: value, value })),
        predicate: (row, value) => row.department === value,
      },
      {
        key: "status",
        label: "statuses",
        options: MEMBER_STATUSES.map((value) => ({ label: value, value })),
        predicate: (row, value) => row.status === value,
      },
      {
        key: "access",
        label: "access levels",
        options: ACCESS_LEVELS.map((value) => ({ label: value, value })),
        predicate: (row, value) => row.access === value,
      },
    ],
    [],
  );

  const memberToDelete = members.find((m) => m.id === deleteId);

  return (
    <div className="space-y-4">
      <SectionCard
        title="Team member logins"
        description="Add team members with a custom email and password for workspace access. Credentials are stored locally in this prototype."
        action={
          <Button size="sm" onClick={openAdd}>
            <Plus className="size-3.5" /> Add team member
          </Button>
        }
      >
        <DataTable
          data={members}
          columns={columns}
          rowKey={(row) => row.id}
          searchText={(row) => [row.name, row.email, row.department, row.access, row.status]}
          filters={filters}
          searchPlaceholder="Search team members..."
          pageSize={8}
        />
      </SectionCard>

      <Dialog open={dialogOpen} onOpenChange={closeDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit team member" : "Add team member"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Update the member's login email, password, or access."
                : "Create a login with a custom email ID and password."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="member-name">Full name</Label>
                <Input
                  id="member-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Riya Sharma"
                  autoComplete="name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-email">Email ID</Label>
                <Input
                  id="member-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="member-password">Password</Label>
              <div className="relative">
                <Input
                  id="member-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  autoComplete="new-password"
                  className="pr-9"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1/2 size-7 -translate-y-1/2"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Access level</Label>
                <Select value={access} onValueChange={(v) => setAccess(v as TeamMemberAccess)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCESS_LEVELS.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Department</Label>
                <Select
                  value={department}
                  onValueChange={(v) => setDepartment(v as Department | "All Departments")}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEPARTMENTS.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as TeamMemberStatus)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MEMBER_STATUSES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="rounded-md bg-muted px-3 py-2 text-[11px] text-muted-foreground">
              Demo note: this workspace stores credentials in local browser storage for prototype use. For production, use a real auth provider with hashed passwords.
            </p>

            <DialogFooter className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => closeDialog(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm">
                {editing ? "Save changes" : "Add member"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Remove team member?"
        description={
          memberToDelete
            ? `This will remove ${memberToDelete.name} (${memberToDelete.email}) from the workspace login list.`
            : "This will remove the selected team member."
        }
        confirmLabel="Remove member"
        destructive
        onConfirm={removeMember}
      />
    </div>
  );
}
