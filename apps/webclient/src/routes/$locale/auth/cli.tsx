// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { SquareTerminal, LoaderCircle } from "lucide-react";
import { Logo } from "@/components/icons";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/auth-context";
import { backend } from "@/modules/backend/backend";
import { useNavigation } from "@/modules/navigation/navigation-context";
import { getBackendUri } from "@/config";
import { ModeToggle } from "@/components/mode-toggle";
import { LocaleLink } from "@/components/locale-link";
import { LocaleSwitcher } from "@/components/page-layouts/default/locale-switcher";
import styles from "./-cli.module.css";

export const Route = createFileRoute("/$locale/auth/cli")({ ssr: false, component: Approval });

function Approval() {
  const { locale } = Route.useParams();
  const { isCustomDomain } = useNavigation();
  const { t } = useTranslation();
  const { user, login, isLoading } = useAuth();
  const linked = /^#code=([0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4})$/.exec(window.location.hash)?.[1];
  const [manual, setManual] = useState("");
  const code = linked ?? manual;
  const [status, setStatus] = useState<"idle" | "approve" | "reject" | "done" | "denied" | "error">("idle");
  const waiting = status === "approve" || status === "reject";
  async function decide(action: "approve" | "reject") {
    if (code.length !== 14 || waiting) return;
    setStatus(action);
    const ok = await backend.decideCLI(locale, code, action).catch(() => false);
    setStatus(ok === true ? (action === "approve" ? "done" : "denied") : "error");
  }
  if (isCustomDomain || window.self !== window.top) return null;
  const finished = status === "done" || status === "denied";
  return (
    <div className={styles.stage}>
      <aside className={styles.brand}>
        <LocaleLink to="/">
          <Logo width={38} />
          AYA
        </LocaleLink>
        <svg viewBox="0 0 800 340" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 13 }, (_, i) => (
            <path key={i} d={`M -10 ${42 + i * 20} C 230 ${-75 + i * 34}, 420 ${225 - i * 10}, 810 ${28 + i * 23}`} />
          ))}
        </svg>
        <div>
          <p>{t("CLI.Headline")}</p>
          <span>{t("CLI.Description")}</span>
        </div>
      </aside>
      <main id="main-content" className={styles.content}>
        <div className={styles.panel}>
          <div className={styles.label}>
            <SquareTerminal size={18} aria-hidden="true" /> AYA CLI
          </div>
          <h1>{status === "done" ? t("CLI.Connected") : status === "denied" ? t("CLI.Denied") : t("CLI.Connect")}</h1>
          {finished ? (
            <p role="status">{status === "done" ? t("CLI.Approved") : t("CLI.Cancelled")}</p>
          ) : (
            <>
              {linked !== undefined ? (
                <code className={styles.code} dir="ltr">
                  {linked}
                </code>
              ) : (
                <label>
                  {t("CLI.Code")}
                  <Input
                    className={styles.code}
                    dir="ltr"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={waiting}
                    value={manual}
                    placeholder="XXXX-XXXX-XXXX"
                    aria-invalid={status === "error"}
                    aria-describedby="cli-warning"
                    onChange={(event) => {
                      const raw = event.target.value.toUpperCase().replaceAll(/[- ]/g, "");
                      if (/^[0-9A-F]{0,12}$/.test(raw)) {
                        setManual(raw.match(/.{1,4}/g)?.join("-") ?? "");
                        setStatus("idle");
                      }
                    }}
                  />
                </label>
              )}
              <p id="cli-warning">{t("CLI.Compare")}</p>
              <strong>{t("CLI.Warning")}</strong>
              <dl>
                {user !== null && (
                  <div>
                    <dt>{t("CLI.Account")}</dt>
                    <dd>
                      <bdi>{user.individual_profile?.title ?? user.name}</bdi>
                      {user.individual_profile_slug != null && <bdi dir="ltr"> @{user.individual_profile_slug}</bdi>}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{t("CLI.Server")}</dt>
                  <dd dir="ltr">{new URL(getBackendUri(), window.location.origin).host}</dd>
                </div>
              </dl>
              {status === "error" && <p role="alert">{t("CLI.Invalid")}</p>}
              {isLoading ? (
                <p>{t("Common.Loading")}</p>
              ) : user === null ? (
                <Button
                  onClick={() => login("/" + locale + "/auth/cli" + (linked === undefined ? "" : "#code=" + linked))}
                >
                  {t("Auth.Login")}
                </Button>
              ) : (
                <>
                  <Button disabled={waiting || code.length !== 14} onClick={() => void decide("approve")}>
                    {status === "approve" && <LoaderCircle className="animate-spin" />}
                    {t("CLI.Approve")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={waiting || code.length !== 14}
                    onClick={() => void decide("reject")}
                  >
                    {status === "reject" && <LoaderCircle className="animate-spin" />}
                    {t("CLI.Reject")}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </main>
      <footer className={styles.footer}>
        <LocaleLink to="/aya/privacy-policy">{t("Layout.Privacy Policy")}</LocaleLink>
        <LocaleLink to="/aya/terms-of-service">{t("Layout.Terms of Service")}</LocaleLink>
        <div>
          <ModeToggle />
          <LocaleSwitcher hash={linked === undefined ? undefined : "code=" + linked} />
        </div>
      </footer>
    </div>
  );
}
