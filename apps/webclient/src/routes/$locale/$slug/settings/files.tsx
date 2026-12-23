// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  FilePlus2,
  FolderPlus,
  Files,
  Folder,
  FileCode2,
  FileText,
  Upload,
  Download,
  Trash2,
  Eye,
  Globe,
  BookOpen,
  LockKeyhole,
  PanelsTopLeft,
  Save,
  CloudUpload,
} from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getBackendUri } from "@/config";
import { backend } from "@/modules/backend/backend";
import type { Snapshot } from "@/modules/backend/files";
import { profileFilesQueryOptions } from "@/modules/backend/queries";
import { useNavigation } from "@/modules/navigation/navigation-context";
import { publishedFiles, renderWebsite, templates, type FileTree } from "@/lib/website";
import { DomainSettings } from "./-domain-settings";
import styles from "./-files.module.css";

export const Route = createFileRoute("/$locale/$slug/settings/files")({ component: Spaces });

function Spaces() {
  const { t } = useTranslation();
  const params = Route.useParams();
  const { isCustomDomain } = useNavigation();
  const { data, isLoading } = useQuery({
    ...profileFilesQueryOptions(params.locale, params.slug),
    enabled: !isCustomDomain,
  });
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (isLoading) return <p>{t("Common.Loading")}</p>;
  if (data === undefined || data === null) return <p role="alert">{t("Workspace.Check files or reload")}</p>;
  return (
    <section className={styles.space}>
      <Editor key={params.slug} initial={data} locale={params.locale} slug={params.slug} setDirty={setDirty} />
    </section>
  );
}
async function readUpload(file: File) {
  if (/\.(html|css|js|txt|md|json)$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    try {
      const content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      return { content, binary: false };
    } catch {
      /* Preserve non-UTF-8 uploads as binary. */
    }
  }
  return new Promise<{ content: string; binary: boolean }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ content: (reader.result as string).split(",")[1], binary: true });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function Editor(props: { initial: Snapshot; locale: string; slug: string; setDirty: (value: boolean) => void }) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState(props.initial);
  const [saved, remember] = useState(props.initial);
  const domains = Object.keys(snapshot.domains);
  const [domain, choose] = useState(domains[0] ?? "");
  const [path, setPath] = useState("");
  const [active, select] = useState(
    Object.hasOwn(snapshot.files, "_site/index.html") ? "_site/index.html" : (Object.keys(snapshot.files)[0] ?? ""),
  );
  const picker = useRef<HTMLInputElement>(null);
  const [manual, showManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, message] = useState("");
  const [preview, setPreview] = useState("");
  const [route, setRoute] = useState("");
  const error = t("Workspace.Check files or reload");
  const files = snapshot.files;
  const paths = new Set(Object.keys(files));
  for (const name of Object.keys(files)) {
    for (let i = name.indexOf("/"); i >= 0; i = name.indexOf("/", i + 1)) paths.add(name.slice(0, i + 1));
  }
  const hasSite = Object.keys(files).some((name) => name.startsWith("_site/") && !name.endsWith("/"));
  const entry = Object.hasOwn(files, active) ? files[active] : undefined;
  function change(next: FileTree, name: string) {
    setSnapshot({ ...snapshot, files: next });
    select(name);
    setPreview("");
    message("");
    props.setDirty(true);
  }
  function create(folder: boolean) {
    const name = path.trim().replace(/\/+$/, "") + (folder ? "/" : "");
    if (!valid(name)) return;
    change(
      {
        ...files,
        [name]: {
          content:
            !folder && name.startsWith("_site/") && Object.hasOwn(templates, name.slice(6))
              ? templates[name.slice(6)]
              : "",
          binary: false,
        },
      },
      name,
    );
    setPath(name);
  }
  function valid(name: string) {
    if (
      name === "" ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").some((part) => part === ".." || part === ".") ||
      name.includes("//") ||
      paths.has(name) ||
      paths.has(name + "/") ||
      name.split("/").some((_, index, parts) => index > 0 && Object.hasOwn(files, parts.slice(0, index).join("/")))
    ) {
      message(error);
      return false;
    }
    return true;
  }
  async function upload(items: File[]) {
    const prefix = path.slice(0, path.lastIndexOf("/") + 1);
    if (
      items.reduce((sum, item) => sum + item.size, 0) > 8 * 1024 * 1024 ||
      items.some((item) => !valid(prefix + item.name))
    ) {
      message(error);
      return;
    }
    setBusy(true);
    try {
      const next = { ...files };
      for (const item of items) {
        const file = await readUpload(item);
        Object.defineProperty(next, prefix + item.name, {
          value: file,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      if (items.length > 0) change(next, prefix + items[0].name);
    } catch {
      message(error);
    } finally {
      setBusy(false);
    }
  }
  async function save(action: string) {
    setBusy(true);
    try {
      const revision = await backend.saveFiles(
        props.locale,
        props.slug,
        action === "save" ? "" : domain,
        snapshot.revision,
        files,
        action,
      );
      if (revision === null) {
        message(error);
        return;
      }
      const updated = {
        revision,
        files,
        domains: action === "save" ? snapshot.domains : { ...snapshot.domains, [domain]: action === "publish" },
      };
      setSnapshot(updated);
      remember(updated);
      props.setDirty(false);
      message(t("Workspace.Saved"));
    } catch {
      message(error);
    } finally {
      setBusy(false);
    }
  }
  async function show() {
    setBusy(true);
    try {
      const parts = route.split("/").filter(Boolean);
      if (
        parts.length > 2 ||
        parts.some((part) => !/^[-a-zA-Z0-9_]+$/.test(part)) ||
        (parts.length === 2 && parts[0] !== "stories")
      ) {
        message(error);
        return;
      }
      const data = await backend.siteData(getBackendUri() + "/" + props.locale, props.locale, props.slug, parts);
      if (data === null) {
        message(error);
        return;
      }
      const result = await renderWebsite(publishedFiles(files), data);
      setPreview('<meta http-equiv="Content-Security-Policy" content="' + result.policy + '">' + result.html);
      message("");
    } catch {
      message(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className={styles.space}>
      <legend className="sr-only">{t("Workspace.Files")}</legend>
      <div className={styles.row}>
        <h2>{t("Workspace.Files")}</h2>
        <Button variant="ghost" size="sm" aria-expanded={manual} onClick={() => showManual(!manual)}>
          <BookOpen />
          HTML · CSS · JS
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const next = { ...files };
            for (const [name, content] of Object.entries(templates))
              next["_site/" + name] ??= { content, binary: false };
            change(next, "_site/index.html");
            setPath("_site/index.html");
          }}
        >
          <PanelsTopLeft />
          {t("Workspace.Add templates")}
        </Button>
      </div>
      {manual && (
        <pre dir="ltr">
          {Object.entries(templates)
            .map(([name, code]) => "_site/" + name + "\n" + code)
            .join("\n\n")}
          {
            '\n\n{{ asset "images/photo.png" }}\n{{ profile.picture }} · {{ story.date }} · {{ story.image }} · {{ page.summary }}'
          }
        </pre>
      )}
      <div className={styles.workbench}>
        <div className={styles.toolbar}>
          <Input
            dir="ltr"
            aria-label={t("Workspace.Path")}
            placeholder={t("Workspace.Path")}
            value={path}
            onChange={(event) => setPath(event.target.value)}
          />
          <Button variant="ghost" size="sm" onClick={() => create(false)}>
            <FilePlus2 />
            {t("Workspace.File")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => create(true)}>
            <FolderPlus />
            {t("Workspace.Folder")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
            <Upload />
            {t("Workspace.Upload")}
          </Button>
          <input
            hidden
            ref={picker}
            type="file"
            multiple
            aria-label={t("Workspace.Upload")}
            onChange={(event) => {
              void upload(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
        </div>
        <div className={styles.grid}>
          <div className={styles.list}>
            <div className={styles.caption}>
              <LockKeyhole size={14} />
              {t("Workspace.Private files")}
            </div>
            {Array.from(paths)
              .sort()
              .map((name) => {
                const parts = name.split("/").filter(Boolean);
                const Icon = name.endsWith("/") ? Folder : /\.(js|html|css)$/.test(name) ? FileCode2 : FileText;
                return (
                  <button
                    key={name}
                    type="button"
                    title={name}
                    aria-label={name}
                    dir="ltr"
                    aria-pressed={active === name}
                    style={{ paddingLeft: 12 + Math.min(parts.length - 1, 6) * 14 }}
                    onClick={() => {
                      select(name);
                      setPath(name);
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{parts.at(-1)}</span>
                  </button>
                );
              })}
          </div>
          <div className={styles.editor}>
            {entry !== undefined && (
              <div className={styles.bar}>
                <bdi title={active}>{active}</bdi>
                {!active.endsWith("/") && (
                  <a
                    aria-label={t("Workspace.Download")}
                    title={t("Workspace.Download")}
                    download={active.split("/").pop()}
                    href={
                      entry.binary
                        ? "data:application/octet-stream;base64," + entry.content
                        : "data:application/octet-stream," + encodeURIComponent(entry.content)
                    }
                  >
                    <Download size={16} />
                  </a>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  title={t("Common.Delete")}
                  aria-label={t("Common.Delete")}
                  disabled={
                    active.endsWith("/") &&
                    Object.keys(files).some((name) => name !== active && name.startsWith(active))
                  }
                  onClick={() => {
                    const next = { ...files };
                    delete next[active];
                    change(next, "");
                    setPath("");
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            )}
            {entry !== undefined && !entry.binary && !active.endsWith("/") ? (
              <Textarea
                dir="ltr"
                className={styles.code}
                aria-label={active}
                spellCheck={false}
                value={entry.content}
                onChange={(event) =>
                  change({ ...files, [active]: { binary: false, content: event.target.value } }, active)
                }
              />
            ) : (
              <div className={styles.empty}>
                <Files size={32} strokeWidth={1.4} />
                <bdi>{active || "/"}</bdi>
                <Button variant="outline" size="sm" onClick={() => picker.current?.click()}>
                  <Upload />
                  {t("Workspace.Upload")}
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className={styles.bottom}>
          <span>
            {t("Workspace.Upload")} → <bdi>{path.slice(0, path.lastIndexOf("/") + 1) || "/"}</bdi>
          </span>
          <span>
            {Object.keys(files).length}/256 · {(new Blob([JSON.stringify(files)]).size / 1048576).toFixed(2)} / 8 MiB
          </span>
        </div>
      </div>
      <div className={styles.row}>
        <span className={styles.feedback} role="status">
          {busy ? t("Common.Loading") : status}
        </span>
        {snapshot !== saved && (
          <Button
            variant="outline"
            onClick={() => {
              if (window.confirm(t("Workspace.Discard changes"))) {
                setSnapshot(saved);
                select(Object.keys(saved.files)[0] ?? "");
                props.setDirty(false);
                setPreview("");
                message("");
                setPath("");
              }
            }}
          >
            {t("Common.Cancel")}
          </Button>
        )}
        <Button disabled={snapshot === saved} onClick={() => void save("save")}>
          <Save />
          {t("Common.Save")}
        </Button>
      </div>
      <section className={styles.publish}>
        <DomainSettings
          locale={props.locale}
          slug={props.slug}
          onVerified={(host) => {
            const updated = { ...snapshot.domains, [host]: false };
            const next = { ...snapshot, domains: updated };
            setSnapshot(next);
            remember(snapshot === saved ? next : { ...saved, domains: updated });
            choose(host);
          }}
        />
        <div className={styles.row}>
          <Globe size={18} />
          {domains.length === 0 ? (
            <p>{t("Workspace.No verified domain")}</p>
          ) : (
            <>
              <select
                dir="ltr"
                aria-label={t("Workspace.Publish")}
                value={domain}
                onChange={(event) => choose(event.target.value)}
              >
                {domains.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
              <Button disabled={!hasSite} variant="outline" onClick={() => void save("publish")}>
                <CloudUpload />
                {t("Workspace.Publish")}
              </Button>
              {snapshot.domains[domain] && (
                <Button variant="outline" onClick={() => void save("unpublish")}>
                  {t("Workspace.Unpublish")}
                </Button>
              )}
            </>
          )}
        </div>
        <p>{t("Workspace.Public folder only")}</p>
        <div className={styles.row}>
          <Input
            dir="ltr"
            aria-label={t("Workspace.Preview")}
            placeholder="/ · /stories/slug · /slug"
            value={route}
            onChange={(event) => setRoute(event.target.value)}
          />
          <Button variant="outline" onClick={() => void show()}>
            <Eye />
            {t("Workspace.Preview")}
          </Button>
        </div>
      </section>
      {preview !== "" && (
        <iframe title={t("Workspace.Preview")} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} />
      )}
    </fieldset>
  );
}
