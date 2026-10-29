import { ButtonLink, PageBody, PageHeader } from "../components/ui.tsx";

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" subtitle="The link may be old or mistyped." />
      <PageBody>
        <div>
          <ButtonLink to="/" variant="primary">
            Go to the dashboard
          </ButtonLink>
        </div>
      </PageBody>
    </>
  );
}
