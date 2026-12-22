// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { useTranslation } from "react-i18next";
import { LocaleLink } from "@/components/locale-link";
import { LocaleBadge } from "@/components/locale-badge";
import type { Story as StoryType, StoryEx } from "@/modules/backend/types";
import { StoryCard } from "./story-card";
import styles from "./story.module.css";

export type StoryProps = {
  profileSlug?: string;
  story: StoryType | StoryEx;
  /** Whether this is rendered on a custom domain (affects link generation) */
  isCustomDomain?: boolean;
};

export function Story(props: StoryProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  let href: string;
  if (props.isCustomDomain === true) {
    href = `/stories/${props.story.slug}`;
  } else if (props.profileSlug !== undefined) {
    href = `/${props.profileSlug}/stories/${props.story.slug}`;
  } else {
    href = `/stories/${props.story.slug}`;
  }

  return (
    <LocaleLink data-slot="card" to={href} className="no-underline block">
      <StoryCard
        story={props.story}
        locale={locale}
        t={t}
        badge={<LocaleBadge localeCode={props.story.locale_code} className={styles.localeBadge} />}
      />
    </LocaleLink>
  );
}
