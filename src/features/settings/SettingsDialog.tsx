import type { RefObject } from "react";
import { X } from "lucide-react";
import { ManagedDialog } from "@/components/ui/managed-dialog";
import type { ThemeSetting } from "@/vite-env";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dialogRef: RefObject<HTMLDialogElement | null>;
  themeSetting: ThemeSetting;
  onChooseTheme: (theme: ThemeSetting) => void | Promise<void>;
  brandMotionLevel: number;
  onBrandMotionLevelChange: (level: number) => void;
};

function brandMotionInterval(level: number) {
  return 26 - level * 2;
}

export function SettingsDialog({
  open,
  onOpenChange,
  dialogRef,
  themeSetting,
  onChooseTheme,
  brandMotionLevel,
  onBrandMotionLevelChange,
}: SettingsDialogProps) {
  return (
    <ManagedDialog open={open} onOpenChange={onOpenChange} dialogRef={dialogRef} className="app-dialog settings-dialog">
      <div className="dialog-card">
        <div className="dialog-heading">
          <div>
            <div className="dialog-kicker">CIMLINE</div>
            <h2>設定</h2>
            <p>表示テーマとロゴの動きを調整できます。拡大率は Ctrl / Cmd + / − で調整、0 でリセットできます。</p>
          </div>
          <button type="button" className="icon-button" aria-label="閉じる" onClick={() => onOpenChange(false)}><X size={17} /></button>
        </div>
        <fieldset className="settings-group">
          <legend>テーマ</legend>
          {([
            ["system", "システムに合わせる", "WindowsまたはmacOSの外観設定を使います。"],
            ["light", "ライト", "明るい配色を使います。"],
            ["dark", "ダーク", "暗い配色を使います。"],
          ] as const).map(([value, label, description]) => (
            <label className={"settings-option" + (themeSetting === value ? " selected" : "")} key={value}>
              <input type="radio" name="theme" value={value} checked={themeSetting === value} onChange={() => void onChooseTheme(value)} />
              <span><strong>{label}</strong><small>{description}</small></span>
            </label>
          ))}
        </fieldset>
        <fieldset className="settings-group settings-motion-group">
          <legend>アイコンの動き</legend>
          <div className="settings-range-heading">
            <label htmlFor="brand-motion-level">動く頻度</label>
            <output htmlFor="brand-motion-level" className="settings-range-value">
              {brandMotionLevel === 0 ? "オフ" : `${brandMotionInterval(brandMotionLevel)}秒ごと`}
            </output>
          </div>
          <input
            id="brand-motion-level"
            className="settings-range"
            type="range"
            min="0"
            max="10"
            step="1"
            value={brandMotionLevel}
            aria-valuetext={brandMotionLevel === 0 ? "オフ" : `${brandMotionInterval(brandMotionLevel)}秒ごと`}
            onChange={(event) => onBrandMotionLevelChange(Number(event.currentTarget.value))}
          />
          <div className="settings-range-ends"><span>オフ</span><span>頻繁</span></div>
        </fieldset>
      </div>
    </ManagedDialog>
  );
}
