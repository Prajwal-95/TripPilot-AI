export function RoleGate({
  role,
  required,
  children,
}: {
  role: string;
  required: string | string[];
  children: React.ReactNode;
}) {
  const reqs = Array.isArray(required) ? required : [required];
  const allowed = reqs.includes(role);
  if (!allowed) return null;
  return <>{children}</>;
}

