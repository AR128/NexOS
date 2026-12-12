export type BiomeMode = 'night' | 'day' | 'dusk'

interface VoxelSceneProps {
  biome: BiomeMode
  dim?: boolean
}

const STARS = [
  { left: '6%', top: '11%', size: 3, delay: '0s' },
  { left: '15%', top: '23%', size: 2, delay: '0.6s' },
  { left: '23%', top: '8%', size: 4, delay: '1.1s' },
  { left: '36%', top: '17%', size: 2, delay: '0.3s' },
  { left: '48%', top: '10%', size: 3, delay: '1.4s' },
  { left: '60%', top: '21%', size: 2, delay: '0.9s' },
  { left: '72%', top: '13%', size: 3, delay: '0.2s' },
  { left: '83%', top: '25%', size: 2, delay: '1.7s' },
  { left: '91%', top: '12%', size: 4, delay: '0.5s' },
  { left: '11%', top: '35%', size: 2, delay: '1.2s' },
  { left: '43%', top: '29%', size: 2, delay: '0.7s' },
  { left: '67%', top: '34%', size: 3, delay: '1.5s' },
]

export function VoxelScene({ biome, dim = false }: VoxelSceneProps) {
  const isNight = biome === 'night'
  const isDusk = biome === 'dusk'

  const skyGradient = isNight
    ? 'linear-gradient(180deg, #060914 0%, #0d1a30 46%, #162a3a 82%, #1b1e24 100%)'
    : isDusk
      ? 'linear-gradient(180deg, #1b1026 0%, #58254d 45%, #c2514e 78%, #eab354 100%)'
      : 'linear-gradient(180deg, #357be2 0%, #63b2f7 52%, #bfe5ff 82%, #e9f2c8 100%)'

  const farMountain = isNight ? '#111d2f' : isDusk ? '#3b1e39' : '#5f87a8'
  const midHill = isNight ? '#182936' : isDusk ? '#4a2638' : '#4a7c59'
  const canopyDark = isNight ? '#1f5324' : isDusk ? '#2f4b26' : '#26782d'
  const canopyLight = isNight ? '#2d7434' : isDusk ? '#426b32' : '#3ca643'

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-all duration-700"
      style={{ background: skyGradient }}
    >
      {dim && <div className="absolute inset-0 z-20 bg-black/55 backdrop-blur-[2px]" />}

      {/* Subtle CRT scanlines */}
      <div className="mc-scanlines absolute inset-0 z-10 opacity-35" />

      {/* Twinkling Pixel Stars (Night & Dusk) */}
      {(isNight || isDusk) &&
        STARS.map((star, index) => (
          <div
            key={index}
            className="mc-twinkle absolute bg-white"
            style={{
              left: star.left,
              top: star.top,
              width: `${star.size}px`,
              height: `${star.size}px`,
              animationDelay: star.delay,
              opacity: isDusk ? 0.55 : 0.9,
            }}
          />
        ))}

      {/* Square Minecraft Sun / Moon */}
      <div
        className={`absolute top-16 right-[11%] h-16 w-16 transition-all duration-700 sm:h-20 sm:w-20 ${
          isNight
            ? 'border-4 border-[#94a3b8] bg-[#e2e8f0] shadow-[0_0_40px_rgba(226,232,240,0.35)]'
            : isDusk
              ? 'border-4 border-[#f97316] bg-[#fbbf24] shadow-[0_0_55px_rgba(251,146,60,0.65)]'
              : 'border-4 border-[#f59e0b] bg-[#fde047] shadow-[0_0_55px_rgba(253,224,71,0.75)]'
        }`}
        style={{ transform: isDusk ? 'translateY(42px)' : 'translateY(0px)' }}
      >
        {isNight && (
          <>
            <div className="absolute top-2 left-3 h-3 w-3 bg-[#cbd5e1]" />
            <div className="absolute right-3 bottom-3 h-4 w-4 bg-[#cbd5e1]" />
          </>
        )}
      </div>

      {/* Floating Sky Island with Pixel Tree */}
      <div className="mc-island-float absolute top-28 left-[8%] hidden sm:block">
        <svg viewBox="0 0 28 24" className="h-24 w-28 drop-shadow-[0_12px_10px_rgba(0,0,0,0.45)]" shapeRendering="crispEdges">
          {/* Island Tree */}
          <rect x="13" y="4" width="2" height="6" fill="#5c3a1f" />
          <rect x="10" y="1" width="8" height="4" fill={canopyLight} />
          <rect x="11" y="0" width="6" height="2" fill="#65d44a" />
          {/* Island Grass */}
          <rect x="4" y="10" width="20" height="3" fill="#4ea832" />
          <rect x="4" y="10" width="20" height="1" fill="#7be259" />
          {/* Island Dirt & Stone Bottom */}
          <rect x="6" y="13" width="16" height="3" fill="#6b472b" />
          <rect x="9" y="16" width="10" height="3" fill="#3a3f4a" />
          <rect x="12" y="19" width="4" height="2" fill="#2b3038" />
          {/* Hanging Vine */}
          <rect x="5" y="13" width="1" height="5" fill="#4ea832" />
          <rect x="22" y="13" width="1" height="4" fill="#3b8f24" />
        </svg>
      </div>

      {/* Drifting Blocky Clouds */}
      <div className="mc-cloud-slow absolute top-20 left-0 w-44 opacity-85">
        <div
          className={`h-5 w-32 ${
            isNight ? 'bg-slate-400/20' : isDusk ? 'bg-amber-200/35' : 'bg-white/90'
          }`}
        />
        <div
          className={`-mt-2 ml-6 h-5 w-36 ${
            isNight ? 'bg-slate-300/25' : isDusk ? 'bg-rose-200/40' : 'bg-white'
          }`}
        />
      </div>
      <div
        className="mc-cloud-med absolute top-40 left-0 w-52 opacity-75"
        style={{ animationDelay: '-22s' }}
      >
        <div
          className={`h-4 w-40 ${
            isNight ? 'bg-slate-400/15' : isDusk ? 'bg-amber-100/30' : 'bg-white/85'
          }`}
        />
        <div
          className={`-mt-1 ml-12 h-4 w-28 ${
            isNight ? 'bg-slate-300/20' : isDusk ? 'bg-orange-200/35' : 'bg-white/95'
          }`}
        />
      </div>

      {/* Floating Pixel XP / Firefly Particles */}
      <div className="mc-ember absolute bottom-28 left-[14%] h-2 w-2 bg-[#7ae856]" />
      <div
        className="mc-ember absolute bottom-32 left-[31%] h-2 w-2 bg-[#fde047]"
        style={{ animationDelay: '-1.3s' }}
      />
      <div
        className="mc-ember absolute right-[24%] bottom-24 h-2 w-2 bg-[#38bdf8]"
        style={{ animationDelay: '-2.4s' }}
      />
      <div
        className="mc-ember absolute right-[10%] bottom-36 h-2 w-2 bg-[#7ae856]"
        style={{ animationDelay: '-0.8s' }}
      />
      <div
        className="mc-ember absolute bottom-24 left-[56%] h-2 w-2 bg-[#c084fc]"
        style={{ animationDelay: '-1.9s' }}
      />

      {/* Pixelated Voxel Mountains, Waterfall, Trees & Glowing Ores */}
      <svg
        viewBox="0 0 160 44"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className="absolute inset-x-0 bottom-0 h-44 w-full sm:h-56"
      >
        {/* Far mountains */}
        <path
          d="M0 44 V22 H12 V16 H22 V11 H34 V17 H46 V23 H60 V14 H72 V9 H86 V15 H98 V21 H114 V13 H128 V8 H142 V16 H160 V44 Z"
          fill={farMountain}
        />

        {/* Animated Waterfall on Right Mountain */}
        <rect x="129" y="11" width="3" height="19" fill="#2563eb" opacity="0.8" />
        <rect x="130" y="13" width="1" height="17" fill="#60a5fa" opacity="0.9" />
        <rect x="128" y="29" width="5" height="1" fill="#e0f2fe" />

        {/* Mid hills */}
        <path
          d="M0 44 V27 H18 V23 H32 V26 H52 V21 H68 V25 H88 V19 H104 V24 H126 V20 H144 V25 H160 V44 Z"
          fill={midHill}
        />

        {/* Pixel Pine/Oak Trees */}
        <rect x="9" y="21" width="2" height="6" fill="#4f331c" />
        <rect x="6" y="16" width="8" height="5" fill={canopyDark} />
        <rect x="7" y="13" width="6" height="3" fill={canopyLight} />

        <rect x="26" y="19" width="2" height="5" fill="#4f331c" />
        <rect x="23" y="14" width="8" height="5" fill={canopyDark} />
        <rect x="24" y="11" width="6" height="3" fill={canopyLight} />

        <rect x="138" y="17" width="2" height="6" fill="#4f331c" />
        <rect x="135" y="12" width="8" height="5" fill={canopyDark} />
        <rect x="136" y="9" width="6" height="3" fill={canopyLight} />

        <rect x="150" y="20" width="2" height="5" fill="#4f331c" />
        <rect x="147" y="15" width="8" height="5" fill={canopyDark} />
        <rect x="148" y="12" width="6" height="3" fill={canopyLight} />

        {/* Glowing Torch on Hill */}
        <rect x="59" y="18" width="1" height="3" fill="#6b4423" />
        <rect x="59" y="17" width="1" height="1" fill="#fde047" />
        <rect x="58" y="16" width="3" height="1" fill="#fb923c" className="mc-ore-glow" />

        {/* Foreground Stepped Grass */}
        <rect x="0" y="30" width="160" height="3" fill="#4ea832" />
        <rect x="0" y="30" width="160" height="1" fill="#7be259" />
        <rect x="18" y="28" width="28" height="2" fill="#4ea832" />
        <rect x="18" y="28" width="28" height="1" fill="#7be259" />
        <rect x="116" y="28" width="26" height="2" fill="#4ea832" />
        <rect x="116" y="28" width="26" height="1" fill="#7be259" />

        {/* Foreground Dirt */}
        <rect x="0" y="33" width="160" height="5" fill="#634229" />
        <rect x="10" y="34" width="4" height="2" fill="#785235" />
        <rect x="74" y="35" width="5" height="2" fill="#52351f" />
        <rect x="136" y="34" width="4" height="2" fill="#785235" />

        {/* Bedrock Stone + Glowing Diamond / Emerald / Redstone Ores */}
        <rect x="0" y="38" width="160" height="6" fill="#282c34" />
        <g className="mc-ore-glow">
          <rect x="22" y="40" width="2" height="2" fill="#38bdf8" />
          <rect x="25" y="41" width="2" height="1" fill="#38bdf8" />
          <rect x="58" y="40" width="2" height="2" fill="#f43f5e" />
          <rect x="92" y="39" width="2" height="2" fill="#4ade80" />
          <rect x="122" y="41" width="2" height="2" fill="#38bdf8" />
          <rect x="142" y="40" width="2" height="1" fill="#4ade80" />
        </g>
      </svg>
    </div>
  )
}
