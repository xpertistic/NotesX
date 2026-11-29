import type { ResolvedThemeTokens } from '../themes';

interface AmbientBackdropProps {
  theme: ResolvedThemeTokens;
}

/**
 * Multi-depth luminous optical backdrop for Liquid Glass mode so every glass
 * surface, toolbar, and modal has real color waves and light contours to
 * refract, blur, and saturate across Android, iOS, and Desktop screens.
 */
export function AmbientBackdrop({ theme }: AmbientBackdropProps) {
  if (!theme.glassOrbs) {
    return null;
  }

  const isDark = theme.appearance === 'dark';
  const { orbA, orbB, orbC } = theme.glassOrbs;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
    >
      {/* Primary luminous chromatic mesh field */}
      <div
        className="absolute -top-28 -left-24 w-[380px] h-[380px] sm:w-[580px] sm:h-[580px] rounded-full blur-[64px] sm:blur-[84px] transition-colors duration-500"
        style={{
          backgroundColor: orbA,
          opacity: isDark ? 0.34 : 0.32,
        }}
      />
      <div
        className="absolute top-[16%] -right-24 w-[340px] h-[340px] sm:w-[540px] sm:h-[540px] rounded-full blur-[68px] sm:blur-[90px] transition-colors duration-500"
        style={{
          backgroundColor: orbB,
          opacity: isDark ? 0.30 : 0.28,
        }}
      />
      <div
        className="absolute -bottom-28 left-[16%] w-[420px] h-[420px] sm:w-[600px] sm:h-[600px] rounded-full blur-[72px] sm:blur-[94px] transition-colors duration-500"
        style={{
          backgroundColor: orbC,
          opacity: isDark ? 0.28 : 0.26,
        }}
      />

      {/* Mid-ground defined caustic ribbons so scrolled glass visibly bends light */}
      <div
        className="absolute top-[34%] left-[8%] w-[260px] h-[140px] sm:w-[460px] sm:h-[200px] -rotate-12 rounded-full blur-[34px] transition-colors duration-500"
        style={{
          background: `linear-gradient(120deg, ${orbB}, ${orbA})`,
          opacity: isDark ? 0.22 : 0.24,
        }}
      />
      <div
        className="absolute bottom-[18%] right-[6%] w-[240px] h-[130px] sm:w-[420px] sm:h-[180px] rotate-12 rounded-full blur-[32px] transition-colors duration-500"
        style={{
          background: `linear-gradient(135deg, ${orbC}, ${orbB})`,
          opacity: isDark ? 0.20 : 0.22,
        }}
      />
    </div>
  );
}
