import { LogoMark } from '@/components/ui/Logo';

interface SplashScreenProps {
  /** عند true تبدأ الشاشة في التلاشي والخروج */
  fading?: boolean;
}

export function SplashScreen({ fading = false }: SplashScreenProps) {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{ background: 'linear-gradient(150deg, #6E5FF0 0%, #5B4BE0 52%, #3A2BAE 100%)' }}
      aria-hidden="true"
    >
      {/* هالات ضوئية متحركة */}
      <div className="animate-splash-glow pointer-events-none absolute top-1/4 left-1/4 h-64 w-64 rounded-full bg-white/20 blur-3xl" />
      <div
        className="animate-splash-glow pointer-events-none absolute right-1/5 bottom-1/4 h-72 w-72 rounded-full bg-white/10 blur-3xl"
        style={{ animationDelay: '0.6s' }}
      />

      <div className="relative flex flex-col items-center">
        <div className="animate-splash-logo relative flex items-center justify-center">
          <span className="animate-pulse-ring pointer-events-none absolute inset-0 rounded-[30px] border-2 border-white/40" />
          <div className="rounded-[30px] bg-white/10 p-1.5 backdrop-blur-sm">
            <LogoMark px={104} className="drop-shadow-[0_24px_60px_rgba(0,0,0,0.45)]" />
          </div>
        </div>

        <h1 className="animate-splash-text mt-6 font-latin text-2xl font-extrabold tracking-tight text-white">
          Learn English
        </h1>
        <p className="animate-splash-text mt-1.5 text-sm font-semibold text-white/80" style={{ animationDelay: '0.5s' }}>
          اتعلّم الإنجليزية بذكاء ومتعة
        </p>

        {/* شريط تحميل رفيع */}
        <div className="mt-9 h-1 w-32 overflow-hidden rounded-full bg-white/20">
          <div className="animate-splash-bar h-full w-full rounded-full bg-white/80" />
        </div>
      </div>
    </div>
  );
}
