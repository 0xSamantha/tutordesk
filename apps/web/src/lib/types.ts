export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
};

export type MeResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    timezone: string;
  };
  memberships: Array<{
    role: "owner" | "tutor" | "parent";
    workspace: WorkspaceSummary;
  }>;
};
