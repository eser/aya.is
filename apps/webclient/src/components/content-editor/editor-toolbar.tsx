// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import * as React from "react";
import { useTranslation } from "react-i18next";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImageIcon,
  Italic,
  Link,
  List,
  ListOrdered,
  PanelLeft,
  PanelRight,
  Plus,
  Quote,
  SplitSquareVertical,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import styles from "./content-editor.module.css";

export type ViewMode = "split" | "editor" | "preview";

type EditorToolbarProps = {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onFormat?: (format: FormatAction) => void;
  onImageUpload?: () => void;
  onBlockInsert?: () => void;
  plusButtonRef?: React.RefObject<HTMLButtonElement | null>;
};

export type FormatAction = "bold" | "italic" | "h2" | "h3" | "ul" | "ol" | "link" | "code" | "quote";

type ToolbarButton = {
  action: FormatAction;
  icon: React.ElementType;
  labelKey: string;
  shortcut?: string;
};

const formatButtons: ToolbarButton[] = [
  { action: "bold", icon: Bold, labelKey: "ContentEditor.Bold", shortcut: "Ctrl+B" },
  { action: "italic", icon: Italic, labelKey: "ContentEditor.Italic", shortcut: "Ctrl+I" },
  { action: "h2", icon: Heading2, labelKey: "ContentEditor.Heading 2" },
  { action: "h3", icon: Heading3, labelKey: "ContentEditor.Heading 3" },
  { action: "ul", icon: List, labelKey: "ContentEditor.Bullet List" },
  { action: "ol", icon: ListOrdered, labelKey: "ContentEditor.Numbered List" },
  { action: "link", icon: Link, labelKey: "ContentEditor.Link", shortcut: "Ctrl+K" },
  { action: "code", icon: Code, labelKey: "ContentEditor.Code" },
  { action: "quote", icon: Quote, labelKey: "ContentEditor.Quote" },
];

export function EditorToolbar(props: EditorToolbarProps) {
  const { t } = useTranslation();
  const { viewMode, onViewModeChange, onFormat, onImageUpload, onBlockInsert, plusButtonRef } = props;

  return (
    <div className={styles.editorToolbar}>
      <div className={styles.toolbarGroup}>
        {formatButtons.map((button) => (
          <Tooltip key={button.action}>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onFormat !== undefined ? () => onFormat(button.action) : undefined}
                  disabled={onFormat === undefined}
                />
              }
            >
              <button.icon className="size-4" />
              <span className="sr-only">{t(button.labelKey)}</span>
            </TooltipTrigger>
            <TooltipContent>
              {t(button.labelKey)}
              {button.shortcut !== undefined && <span className="ml-2 text-muted-foreground">{button.shortcut}</span>}
            </TooltipContent>
          </Tooltip>
        ))}

        <div className="mx-2 h-4 w-px bg-border" />

        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon-sm" onClick={onImageUpload} disabled={onImageUpload === undefined} />
            }
          >
            <ImageIcon className="size-4" />
            <span className="sr-only">{t("ContentEditor.Insert Image")}</span>
          </TooltipTrigger>
          <TooltipContent>{t("ContentEditor.Insert Image")}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                ref={plusButtonRef}
                variant="ghost"
                size="icon-sm"
                onClick={onBlockInsert}
                disabled={onBlockInsert === undefined}
              />
            }
          >
            <Plus className="size-4" />
            <span className="sr-only">{t("Blocks.Insert Block")}</span>
          </TooltipTrigger>
          <TooltipContent>{t("Blocks.Insert Block")}</TooltipContent>
        </Tooltip>
      </div>

      <ButtonGroup>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-pressed={viewMode === "editor"}
                variant={viewMode === "editor" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => onViewModeChange("editor")}
              />
            }
          >
            <PanelLeft className="size-4" />
            <span className="sr-only">{t("ContentEditor.Editor Only")}</span>
          </TooltipTrigger>
          <TooltipContent>{t("ContentEditor.Editor Only")}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-pressed={viewMode === "split"}
                variant={viewMode === "split" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => onViewModeChange("split")}
              />
            }
          >
            <SplitSquareVertical className="size-4" />
            <span className="sr-only">{t("ContentEditor.Split View")}</span>
          </TooltipTrigger>
          <TooltipContent>{t("ContentEditor.Split View")}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-pressed={viewMode === "preview"}
                variant={viewMode === "preview" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => onViewModeChange("preview")}
              />
            }
          >
            <PanelRight className="size-4" />
            <span className="sr-only">{t("ContentEditor.Preview Only")}</span>
          </TooltipTrigger>
          <TooltipContent>{t("ContentEditor.Preview Only")}</TooltipContent>
        </Tooltip>
      </ButtonGroup>
    </div>
  );
}
