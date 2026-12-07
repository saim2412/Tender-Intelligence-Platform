import SettingsPage from "../../ui/settings";

export default function SettingsRoute() {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA;
  const branch = process.env.VERCEL_GIT_COMMIT_REF;
  const build = process.env.VERCEL_ENV ?? "Local";
  return (
    <>
      <SettingsPage />
      <p className="mt-6 text-sm text-slate-500">
        Build: {build}{branch ? ` · ${branch}` : ""}{commit ? ` · ${commit.slice(0, 7)}` : ""}
      </p>
    </>
  );
}
