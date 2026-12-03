import { ButtonLink, PageBody, PageHeader } from "../components/ui.tsx";
import { t } from "../i18n/index.ts";

export function NotFoundPage() {
  return (
    <>
      <PageHeader title={t("Page not found")} subtitle={t("The link may be old or mistyped.")} />
      <PageBody>
        <div>
          <ButtonLink to="/" variant="primary">
            {t("Go to the dashboard")}
          </ButtonLink>
        </div>
      </PageBody>
    </>
  );
}
