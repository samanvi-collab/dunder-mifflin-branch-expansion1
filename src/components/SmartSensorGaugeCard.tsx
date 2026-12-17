import { Droplets, Thermometer, Users, Zap } from 'lucide-react';
import { SENSOR_METADATA, type MonitoringReading, type SensorType } from '../types/monitoring';

interface SmartSensorGaugeCardProps {
  sensorType: SensorType;
  reading?: MonitoringReading;
  threshold: number;
}

const GAUGE_ACCENTS: Record<
  SensorType,
  {
    strokeStart: string;
    strokeEnd: string;
    halo: string;
    iconBg: string;
    Icon: typeof Thermometer;
    scaleMax: (threshold: number) => number;
  }
> = {
  temperature: {
    strokeStart: '#D88B7C',
    strokeEnd: '#B85C4D',
    halo: 'rgba(216, 139, 124, 0.24)',
    iconBg: 'bg-[#FBF0ED] border-[#B85C4D]/25 text-[#B85C4D]',
    Icon: Thermometer,
    scaleMax: (t) => Math.max(45, t * 1.45),
  },
  humidity: {
    strokeStart: '#89AEC4',
    strokeEnd: '#4F7E99',
    halo: 'rgba(137, 174, 196, 0.24)',
    iconBg: 'bg-[#EEF5F9] border-[#4F7E99]/25 text-[#4F7E99]',
    Icon: Droplets,
    scaleMax: () => 100,
  },
  occupancy: {
    strokeStart: '#B8A5CA',
    strokeEnd: '#8A6A9E',
    halo: 'rgba(184, 165, 202, 0.26)',
    iconBg: 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#8A6A9E]',
    Icon: Users,
    scaleMax: (t) => Math.max(35, Math.ceil(t * 1.4)),
  },
  electricity: {
    strokeStart: '#6FA991',
    strokeEnd: '#2B7A5B',
    halo: 'rgba(111, 169, 145, 0.24)',
    iconBg: 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]',
    Icon: Zap,
    scaleMax: (t) => Math.max(60, t * 1.5),
  },
};

export function SmartSensorGaugeCard({
  sensorType,
  reading,
  threshold,
}: SmartSensorGaugeCardProps) {
  const meta = SENSOR_METADATA[sensorType];
  const accent = GAUGE_ACCENTS[sensorType];
  const Icon = accent.Icon;

  const isBreached = reading !== undefined && reading.value > threshold;
  const maxScale = accent.scaleMax(threshold);
  const clampedValue = reading ? Math.min(Math.max(reading.value, 0), maxScale) : 0;
  const ratio = reading ? clampedValue / maxScale : 0;
  const thresholdRatio = Math.min(Math.max(threshold / maxScale, 0.05), 0.98);

  // 270-degree precision instrument arc (r = 38 -> circumference = 238.76, arc = 179.07)
  const radius = 38;
  const fullCircumference = 2 * Math.PI * radius;
  const arcLength = fullCircumference * 0.75;
  const dashFill = ratio * arcLength;
  const thresholdAngleDeg = 135 + thresholdRatio * 270;
  const thresholdRad = (thresholdAngleDeg * Math.PI) / 180;
  const markerX = 50 + Math.cos(thresholdRad) * radius;
  const markerY = 50 + Math.sin(thresholdRad) * radius;

  const gradientId = `na-gauge-grad-${sensorType}`;

  return (
    <article
      className={`na-card-hover rounded-3xl p-4 space-y-3 border ${
        isBreached
          ? 'bg-gradient-to-br from-[#FDEEEF]/95 via-[#FBF0F2]/90 to-[#FFFFFF]/90 border-[#B83B4B]/35 shadow-[0_18px_36px_-24px_rgba(184,59,75,0.3)]'
          : 'na-glass-panel'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0 ${
              isBreached
                ? 'bg-[#FDEEEF] border-[#B83B4B]/30 text-[#B83B4B]'
                : accent.iconBg
            }`}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-[#1E1B1A] truncate">{meta.label}</h3>
            <p className="text-[10px] font-mono text-[#7C736D] truncate">
              {reading?.dataSource === 'actual_sensor' ? 'Actual Sensor' : 'Simulated'}
            </p>
          </div>
        </div>

        {isBreached && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#B83B4B] shrink-0">
            <span className="na-live-dot w-2 h-2 rounded-full bg-[#B83B4B]" aria-hidden="true" />
            Alert
          </span>
        )}
      </div>

      {/* Circular Editorial Gauge Dial */}
      <div className="flex items-center gap-3.5">
        <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
          <div
            className="absolute inset-3 rounded-full blur-md pointer-events-none opacity-65"
            style={{ background: isBreached ? 'rgba(184, 59, 75, 0.22)' : accent.halo }}
            aria-hidden="true"
          />
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full drop-shadow-[0_6px_12px_rgba(102,64,68,0.1)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isBreached ? '#D86B79' : accent.strokeStart} />
                <stop offset="100%" stopColor={isBreached ? '#B83B4B' : accent.strokeEnd} />
              </linearGradient>
            </defs>

            {/* Track */}
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="rgba(255, 253, 250, 0.78)"
              stroke="rgba(30, 27, 26, 0.09)"
              strokeWidth="7.5"
              strokeDasharray={`${arcLength} ${fullCircumference}`}
              strokeLinecap="round"
              transform="rotate(135 50 50)"
            />

            {/* Active Arc */}
            {reading && (
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="7.5"
                strokeDasharray={`${dashFill} ${fullCircumference}`}
                strokeLinecap="round"
                transform="rotate(135 50 50)"
              />
            )}

            {/* Threshold Tick Dot */}
            <circle
              cx={markerX}
              cy={markerY}
              r="3"
              fill="#1E1B1A"
              stroke="#FFFDF9"
              strokeWidth="1.2"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pt-1">
            <span
              className={`text-base font-bold font-mono tabular-nums leading-none ${
                isBreached ? 'text-[#B83B4B]' : 'text-[#1E1B1A]'
              }`}
            >
              {reading ? reading.value : '—'}
            </span>
            <span className="mt-0.5 text-[10px] font-mono text-[#7C736D]">{meta.unit}</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <p className="text-[11px] text-[#6E655F]">Threshold Limit</p>
            <p className="text-xs font-mono font-semibold text-[#1E1B1A] tabular-nums">
              {threshold} {meta.unit}
            </p>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 rounded-full na-bar-track overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.round(ratio * 100)}%`,
                  background: isBreached
                    ? 'linear-gradient(90deg, #D86B79, #B83B4B)'
                    : `linear-gradient(90deg, ${accent.strokeStart}, ${accent.strokeEnd})`,
                }}
              />
            </div>
            <p
              className={`text-[10px] font-mono tabular-nums truncate ${
                isBreached ? 'text-[#B83B4B] font-semibold' : 'text-[#6E655F]'
              }`}
            >
              {isBreached
                ? `Exceeds by ${(reading!.value - threshold).toFixed(1)} ${meta.unit}`
                : reading
                  ? `${reading.branchId} · Normal`
                  : 'No telemetry'}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
