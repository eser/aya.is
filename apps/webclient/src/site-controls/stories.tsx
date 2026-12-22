// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import "./media";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { StoryCard } from "@/components/userland/story/story-card";
import styles from "@/components/userland/story/story.module.css";
import { isValidLocale } from "@/lib/locale-utils";
import { groupStoryPage, ITEMS_PER_PAGE } from "@/lib/story-page";
import type { storyListItem } from "@/lib/website";
import "./stories.css";

type Item = ReturnType<typeof storyListItem>;
type StoryLabels = {
  previous: string;
  next: string;
  empty: string;
  locales: Record<string, string>;
  labels: Record<string, string>;
};

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
}

function StoryList(props: { stories: Item[]; locale: string; labels: StoryLabels; search: HTMLInputElement | null }) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const labels = props.labels;
  useEffect(() => {
    const input = props.search;
    if (input === null) return;
    const filter = () => {
      setQuery(normalize(input.value.trim()));
      setOffset(0);
    };
    filter();
    input.addEventListener("input", filter);
    return () => input.removeEventListener("input", filter);
  }, [props.search]);
  const matches =
    query === ""
      ? props.stories
      : props.stories.filter((story) =>
          normalize([story.title, story.summary, story.published_at].join(" ")).includes(query),
        );
  const pages = Math.ceil(matches.length / ITEMS_PER_PAGE);
  const groups = groupStoryPage(matches, props.locale, offset);
  function go(next: number) {
    setOffset(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: "start" });
  }
  return (
    <div className="aya-stories" ref={list} tabIndex={-1}>
      {matches.length === 0 && <p role="status">{labels.empty}</p>}
      {groups.map((group) => (
        <section key={group.monthYear}>
          <h2>{group.monthYear}</h2>
          {group.stories.map((story) => {
            const code = story.locale_code ?? "";
            const badge =
              code !== props.locale && isValidLocale(code) ? (
                <span className={styles.localeBadge}>{labels.locales[code]}</span>
              ) : null;
            return (
              <a
                data-slot="card"
                key={story.slug}
                href={"/" + props.locale + "/stories/" + encodeURIComponent(story.slug ?? "")}
              >
                <StoryCard story={story} locale={props.locale} badge={badge} t={(key) => labels.labels[key]} />
              </a>
            );
          })}
        </section>
      ))}
      {pages > 1 && (
        <nav>
          <button type="button" disabled={offset === 0} onClick={() => go(offset - ITEMS_PER_PAGE)}>
            <ChevronLeft aria-hidden size={16} />
            {labels.previous}
          </button>
          {Array.from({ length: pages }, (_, i) => i * ITEMS_PER_PAGE).map((start, i) => (
            <button
              type="button"
              key={start}
              aria-current={start === offset ? "page" : undefined}
              onClick={() => go(start)}
            >
              {i + 1}
            </button>
          ))}
          <button
            type="button"
            disabled={offset + ITEMS_PER_PAGE >= matches.length}
            onClick={() => go(offset + ITEMS_PER_PAGE)}
          >
            {labels.next}
            <ChevronRight aria-hidden size={16} />
          </button>
        </nav>
      )}
    </div>
  );
}

function mountStoryLists(locale: string, labels: StoryLabels) {
  const search = document.querySelector<HTMLInputElement>("input[data-aya-story-search]");
  for (const node of document.querySelectorAll<HTMLElement>("[data-aya-stories]")) {
    const stories = JSON.parse(node.dataset.ayaStories ?? "[]") as Item[];
    createRoot(node).render(<StoryList stories={stories} locale={locale} labels={labels} search={search} />);
  }
}

declare const __STORY_LABELS__: Record<string, StoryLabels>;
const language = document.documentElement.lang;
const locale = isValidLocale(language) ? language : "en";
mountStoryLists(locale, __STORY_LABELS__[locale]);
