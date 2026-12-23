// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { backend } from "@/modules/backend/backend";
import { profileDomainsQueryOptions } from "@/modules/backend/queries";
import styles from "./-files.module.css";

export function DomainSettings(props: { locale: string; slug: string; onVerified: (host: string) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const options = profileDomainsQueryOptions(props.locale, props.slug);
  const { data, isLoading, isError } = useQuery(options);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const error = t("Workspace.Domain error");
  async function submit(action: "add" | "verify", domain: string) {
    setBusy(true);
    setNotice("");
    try {
      await client.cancelQueries({ queryKey: options.queryKey });
      const result = await backend.profileDomains(props.locale, props.slug, action, domain);
      if (result === null) {
        setNotice(error);
        return;
      }
      client.setQueryData(options.queryKey, result);
      switch (result.status) {
        case "verified":
          props.onVerified(domain);
          setNotice(t("Workspace.Domain verified"));
          break;
        case "pending":
          setName("");
          break;
        case "txt_pending":
          setNotice(t("Workspace.TXT pending"));
          break;
        case "routing_pending":
          setNotice(t("Workspace.Routing pending"));
          break;
      }
    } catch {
      setNotice(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.domains}>
      <h2>{t("Workspace.Custom domains")}</h2>
      <form
        className={styles.row}
        onSubmit={(event) => {
          event.preventDefault();
          void submit("add", name.trim());
        }}
      >
        <Input
          required
          dir="ltr"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={248}
          placeholder="example.com"
          aria-label={t("Workspace.Domain name")}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" variant="outline" disabled={busy || isLoading || name.trim() === ""}>
          {t("Workspace.Add domain")}
        </Button>
      </form>
      <div role="status">{notice || (isError ? error : "")}</div>
      {data !== undefined && data !== null && data.pending.length > 0 && (
        <p role="status">{t("Workspace.DNS instructions")}</p>
      )}
      {data?.pending.map((claim) => (
        <section className={styles.claim} key={claim.domain}>
          <h3 dir="ltr">{claim.domain}</h3>
          <dl dir="ltr">
            <dt>TXT</dt>
            <dd>
              <code>{claim.txt_name}</code> → <code>{claim.txt_value}</code>
            </dd>
            <dt>CNAME</dt>
            <dd>
              <code>{data.target.cname}</code>
            </dd>
            {data.target.ipv4 !== "" && (
              <>
                <dt>A</dt>
                <dd>
                  <code>{data.target.ipv4}</code>
                </dd>
              </>
            )}
            {data.target.ipv6 !== "" && (
              <>
                <dt>AAAA</dt>
                <dd>
                  <code>{data.target.ipv6}</code>
                </dd>
              </>
            )}
          </dl>
          <Button type="button" disabled={busy} onClick={() => void submit("verify", claim.domain)}>
            {t("Workspace.Verify domain")} <bdi>{claim.domain}</bdi>
          </Button>
        </section>
      ))}
    </section>
  );
}
