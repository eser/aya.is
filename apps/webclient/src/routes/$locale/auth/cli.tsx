// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { ArrowRight, Check, ShieldCheck, SquareTerminal, LoaderCircle } from "lucide-react";
import { Logo } from "@/components/icons";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/auth-context";
import { backend } from "@/modules/backend/backend";
import { useNavigation } from "@/modules/navigation/navigation-context";
import styles from "./-cli.module.css";

export const Route = createFileRoute("/$locale/auth/cli")({ ssr: false, component: Approval });

function Approval() {
  const { locale } = Route.useParams();
  const { isCustomDomain } = useNavigation();
  const { t } = useTranslation();
  const { user, login, isLoading } = useAuth();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "waiting" | "done" | "error">("idle");
  async function approve() {
    setStatus("waiting");
    const approved = await backend.approveCLI(locale, code).catch(() => false);
    setStatus(approved === true ? "done" : "error");
  }
  if (isCustomDomain || window.self !== window.top) return null;
  const done = status === "done";
  const waiting = status === "waiting";
  const profile = user?.individual_profile;
  const home = "/" + locale + "/" + (user?.individual_profile_slug ?? "");
  return (
    <section className={styles.stage}>
      <div className={styles.panel}>
        <div className={styles.pair} aria-hidden="true" data-done={done}>
          <span>
            <Logo width={32} />
          </span>
          <i />
          {done ? <Check size={20} /> : <span className={styles.dots}>•••</span>}
          <i />
          <span>
            <SquareTerminal size={32} strokeWidth={1.5} />
          </span>
        </div>
        <h1>{done ? t("CLI.Connected") : t("CLI.Connect")}</h1>
        {isLoading ? (
          <p>{t("Common.Loading")}</p>
        ) : user === null ? (
          <Button onClick={() => login("/" + locale + "/auth/cli")}>{t("Auth.Login")}</Button>
        ) : (
          <>
            <div className={styles.identity}>
              <span aria-hidden="true">
                {profile?.profile_picture_uri != null ? (
                  <img alt="" src={profile.profile_picture_uri} />
                ) : (
                  user.name.slice(0, 1)
                )}
              </span>
              <strong>{profile?.title ?? user.name}</strong>
              {user.individual_profile_slug !== undefined && <bdi>@{user.individual_profile_slug}</bdi>}
            </div>
            {done ? (
              <div className={styles.success}>
                <p role="status">{t("CLI.Approved")}</p>
                <a href={home}>
                  aya.is/{user.individual_profile_slug} <ArrowRight size={16} />
                </a>
              </div>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (code.length === 14 && !waiting) void approve();
                }}
              >
                <label htmlFor="cli-code">
                  {t("CLI.Code")} <code>aya login</code>
                </label>
                <Input
                  id="cli-code"
                  className={styles.code}
                  dir="ltr"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={waiting}
                  value={code}
                  placeholder="XXXX–XXXX–XXXX"
                  aria-invalid={status === "error"}
                  aria-describedby="cli-warning cli-error"
                  onChange={(event) => {
                    const raw = event.target.value
                      .toUpperCase()
                      .replaceAll(/[^0-9A-F]/g, "")
                      .slice(0, 12);
                    setCode(raw.match(/.{1,4}/g)?.join("-") ?? "");
                    setStatus("idle");
                  }}
                />
                {status === "error" && (
                  <p id="cli-error" role="alert">
                    {t("CLI.Invalid")}
                  </p>
                )}
                <div className={styles.warning} id="cli-warning">
                  <ShieldCheck size={19} />
                  <p>{t("CLI.Warning")}</p>
                </div>
                <div className={styles.actions}>
                  <a href={home}>{t("Common.Cancel")}</a>
                  <Button type="submit" disabled={waiting || code.length !== 14}>
                    {t("CLI.Approve")}
                    {waiting ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </section>
  );
}
