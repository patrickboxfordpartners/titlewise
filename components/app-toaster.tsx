"use client"

import { Toaster } from "sonner"
import { useThemeColors } from "@/lib/useThemeColors"

/** Site-wide toast outlet that follows the app's class-based dark mode. */
export function AppToaster() {
  const { isDark } = useThemeColors()
  return <Toaster theme={isDark ? "dark" : "light"} position="bottom-right" />
}
