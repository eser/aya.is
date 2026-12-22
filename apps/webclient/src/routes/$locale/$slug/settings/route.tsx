// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
// Profile settings layout
import { createFileRoute, Outlet, redirect, useMatches } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { LocaleLink } from "@/components/locale-link";
import { backend } from "@/modules/backend/backend";
import { ProfileSidebarLayout } from "@/components/profile-sidebar-layout";
import { useNavigation } from "@/modules/navigation/navigation-context";
import { useAuth } from "@/lib/auth/auth-context";

export const Route = createFileRoute("/$locale/$slug/settings")({
  ssr: false,
  loader: async ({ params }) => {
    const { locale, slug } = params;

    // Fetch permissions first — if this fails, redirect to profile page
    let permissions;
    try {
      permissions = await backend.getProfilePermissions(locale, slug);
    } catch {
      throw redirect({ to: "/$locale/$slug", params: { locale, slug } });
    }

    if (permissions === null || !permissions.can_edit) {
      throw redirect({ to: "/$locale/$slug", params: { locale, slug } });
    }

    // Profile fetch is non-critical for the settings layout
    const profile = await backend.getProfile(locale, slug);

    return { permissions, profile, locale, slug };
  },
  component: SettingsLayout,
});

function SettingsLayout() {
  const { t } = useTranslation();
  const params = Route.useParams();
  const { permissions, profile, locale, slug } = Route.useLoaderData();
  const matches = useMatches();
  const { user } = useAuth();
  const { isCustomDomain } = useNavigation();

  if (profile === null) {
    return null;
  }

  // The privacy tab acts on the signed-in user's own account, so it only shows on their own individual profile.
  const showPrivacyTab = profile.kind === "individual" && user !== null && user.individual_profile_slug === slug;

  // Check if we're on a full-width route (edit/new pages need full screen without sidebar)
  const isFullWidthRoute = matches.some((match) =>
    // match.pathname.endsWith("/edit") || match.pathname.endsWith("/new")
    match.pathname.endsWith("/pages/new"),
  );

  if (isFullWidthRoute) {
    return <Outlet />;
  }

  return (
    <ProfileSidebarLayout
      profile={profile}
      slug={slug}
      locale={locale}
      viewerMembershipKind={permissions?.viewer_membership_kind}
    >
      <div className="space-y-6">
        <div>
          <h2 className="font-serif text-2xl font-bold text-foreground">{t("Common.Settings")}</h2>
          <p className="text-muted-foreground">
            {t("Profile.Manage your profile information, links, and preferences.")}
          </p>
        </div>

        <nav className="flex flex-wrap gap-x-4 gap-y-2 border-b">
          <LocaleLink
            to={`/${params.slug}/settings`}
            activeOptions={{ exact: true }}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Common.General")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/links`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Profile.Social Links")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/pages`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Profile.Pages")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/stories`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Layout.Stories")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/points`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Common.Points")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/access`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Profile.Access")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/resources`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Profile.Resources")}
          </LocaleLink>
          <LocaleLink
            to={`/${params.slug}/settings/bulletins`}
            className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
            activeProps={{
              className:
                "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
            }}
          >
            {t("Common.Bulletins")}
          </LocaleLink>
          {!isCustomDomain && (showPrivacyTab || permissions?.viewer_membership_kind === "owner") && (
            <LocaleLink
              to={`/${params.slug}/settings/files`}
              className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              activeProps={{
                className:
                  "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
              }}
            >
              {t("Workspace.Files")}
            </LocaleLink>
          )}
          {showPrivacyTab && (
            <LocaleLink
              to={`/${params.slug}/settings/privacy`}
              className="relative pb-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              activeProps={{
                className:
                  "relative pb-2 text-sm font-medium text-foreground after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-foreground",
              }}
            >
              {t("Privacy.Privacy")}
            </LocaleLink>
          )}
        </nav>

        <Outlet />
      </div>
    </ProfileSidebarLayout>
  );
}
