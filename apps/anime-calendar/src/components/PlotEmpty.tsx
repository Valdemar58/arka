import { EmptyState } from "./ui";

export function PlotEmpty({ title, disabled, children }: { title: string; disabled?: boolean; children?: React.ReactNode }) {
  return <EmptyState title={disabled ? "Сюжетный анализ отключён" : title}>
    {disabled ? "Новые данные появятся после включения анализа и разбора серий." : children}
  </EmptyState>;
}
