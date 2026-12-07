import TenderUpload from "../ui/tender-upload";
import { OverviewSummary, RecentTenders } from "../ui/overview-summary";
import { WorkflowProgress } from "../ui/workspace-shell";

export default function OverviewPage() {
  return (
    <div className="overview-page">
      <header className="page-heading">
        <div>
          <h1>Overview</h1>
          <p>Analyze tender documents and track your bid reviews.</p>
        </div>
        <a href="#upload-heading" className="primary-action">Upload tender <span aria-hidden="true">↑</span></a>
      </header>
      <OverviewSummary />
      <div className="overview-columns">
        <div className="overview-primary"><TenderUpload /></div>
        <div className="overview-secondary">
          <WorkflowProgress />
          <RecentTenders />
        </div>
      </div>
    </div>
  );
}
