import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Pause,
  Play,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { Branch } from '../types/branch';
import {
  SENSOR_METADATA,
  SENSOR_TYPES,
  type ManualReadingInput,
  type SensorType,
} from '../types/monitoring';

interface IoTSimulationControlsProps {
  branches: Branch[];
  activeBranchId: string;
  isSimulationRunning: boolean;
  onToggleSimulation: (running: boolean) => void;
  onGenerateSampleBatch: (branchId: string) => void;
  onSimulateViolation: (branchId: string, sensorType?: SensorType) => void;
  onSimulateRecovery: (branchId: string) => void;
  onRecordManualReading: (input: ManualReadingInput) => { ok: boolean; error?: string };
}

export function IoTSimulationControls({
  branches,
  activeBranchId,
  isSimulationRunning,
  onToggleSimulation,
  onGenerateSampleBatch,
  onSimulateViolation,
  onSimulateRecovery,
  onRecordManualReading,
}: IoTSimulationControlsProps) {
  const [targetBranchId, setTargetBranchId] = useState(activeBranchId);
  const [sensorType, setSensorType] = useState<SensorType>('temperature');
  const [valueInput, setValueInput] = useState('31.5');
  const [formFeedback, setFormFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(
    null
  );
  const [showHardwareSpec, setShowHardwareSpec] = useState(false);

  useEffect(() => {
    if (activeBranchId) {
      setTargetBranchId(activeBranchId);
    }
  }, [activeBranchId]);

  const selectedMeta = SENSOR_METADATA[sensorType];

  const handleSensorChange = (nextType: SensorType) => {
    setSensorType(nextType);
    setFormFeedback(null);
    switch (nextType) {
      case 'temperature':
        setValueInput('31.5');
        break;
      case 'humidity':
        setValueInput('74');
        break;
      case 'occupancy':
        setValueInput('30');
        break;
      case 'electricity':
        setValueInput('52.5');
        break;
    }
  };

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormFeedback(null);

    const parsed = Number(valueInput);
    const result = onRecordManualReading({
      branchId: targetBranchId,
      sensorType,
      value: parsed,
    });

    if (!result.ok) {
      setFormFeedback({ type: 'error', text: result.error ?? 'Invalid reading input.' });
      return;
    }

    setFormFeedback({
      type: 'ok',
      text: `Recorded simulated ${selectedMeta.label.toLowerCase()} reading (${parsed} ${selectedMeta.unit}) for ${targetBranchId}.`,
    });
  };

  return (
    <section className="na-glass-panel rounded-3xl p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#FAF2E6] border border-[#B4691E]/22 text-[#B4691E] flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#1E1B1A]">
                Demo Simulation Mode — IoT Telemetry Controls
              </h2>
              <span className="text-[11px] font-mono font-semibold text-[#B4691E]">
                · Simulated Data Only
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#5C534E]">
              Physical ESP32/Arduino sensors are not attached. All readings generated or entered here
              are explicitly tagged <span className="font-mono text-[#9B5816]">simulation</span> in
              temporary in-memory state.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleSimulation(!isSimulationRunning)}
            disabled={!targetBranchId}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full transition-all cursor-pointer disabled:opacity-50 ${
              isSimulationRunning
                ? 'bg-[#FAF2E6] text-[#9B5816] border border-[#B4691E]/35 hover:bg-[#F5E6D0]'
                : 'bg-[#1E1B1A] text-white hover:bg-[#352F2D] shadow-[0_10px_22px_-12px_rgba(30,27,26,0.45)]'
            }`}
          >
            {isSimulationRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Pause Auto-Stream
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Start Auto-Stream (4s)
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => targetBranchId && onGenerateSampleBatch(targetBranchId)}
            disabled={!targetBranchId}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:bg-white cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
            Generate Sample Batch
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-4 border-t border-[#1E1B1A]/8">
        {/* Manual Sample Entry */}
        <form onSubmit={handleManualSubmit} className="xl:col-span-7 space-y-3">
          <h3 className="text-xs font-semibold text-[#5C534E]">Manual Simulated Reading Entry</h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div>
              <label htmlFor="sim-branch" className="block text-[11px] font-medium text-[#6E655F]">
                Branch
              </label>
              <select
                id="sim-branch"
                value={targetBranchId}
                onChange={(e) => setTargetBranchId(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 text-xs font-medium na-input rounded-xl cursor-pointer"
              >
                {branches.map((branch) => (
                  <option key={branch.branchId} value={branch.branchId}>
                    {branch.branchId} – {branch.city}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-sensor" className="block text-[11px] font-medium text-[#6E655F]">
                Sensor Parameter
              </label>
              <select
                id="sim-sensor"
                value={sensorType}
                onChange={(e) => handleSensorChange(e.target.value as SensorType)}
                className="mt-1 w-full px-2.5 py-2 text-xs font-medium na-input rounded-xl cursor-pointer"
              >
                {SENSOR_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {SENSOR_METADATA[type].label} ({SENSOR_METADATA[type].unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-value" className="block text-[11px] font-medium text-[#6E655F]">
                Value ({selectedMeta.unit})
              </label>
              <input
                id="sim-value"
                type="number"
                step={selectedMeta.step}
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
                required
                className="mt-1 w-full px-2.5 py-2 text-xs font-mono na-input rounded-xl"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={!targetBranchId}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E1B1A] bg-white border border-[#1E1B1A]/15 rounded-xl hover:bg-[#FAF6F0] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                Inject Reading
              </button>
            </div>
          </div>

          {formFeedback && (
            <p
              role={formFeedback.type === 'error' ? 'alert' : 'status'}
              className={`text-xs flex items-center gap-1.5 ${
                formFeedback.type === 'error' ? 'text-[#B83B4B]' : 'text-[#2B7A5B]'
              }`}
            >
              {formFeedback.type === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{formFeedback.text}</span>
            </p>
          )}
        </form>

        {/* Threshold Violation & Recovery Triggers */}
        <div className="xl:col-span-5 space-y-3">
          <h3 className="text-xs font-semibold text-[#5C534E]">
            Simulate Threshold Violations &amp; Recovery ({targetBranchId || 'No branch'})
          </h3>

          <div className="flex flex-wrap gap-2">
            {SENSOR_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                disabled={!targetBranchId}
                onClick={() => targetBranchId && onSimulateViolation(targetBranchId, type)}
                className="px-3 py-1.5 text-xs font-medium text-[#9C2A39] bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-full hover:bg-[#FADCE0] disabled:opacity-50 cursor-pointer"
              >
                Spike {SENSOR_METADATA[type].label}
              </button>
            ))}
            <button
              type="button"
              disabled={!targetBranchId}
              onClick={() => targetBranchId && onSimulateViolation(targetBranchId)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#B83B4B] rounded-full hover:bg-[#9C2A39] disabled:opacity-50 cursor-pointer"
            >
              Spike All Sensors
            </button>
            <button
              type="button"
              disabled={!targetBranchId}
              onClick={() => targetBranchId && onSimulateRecovery(targetBranchId)}
              className="px-3 py-1.5 text-xs font-medium text-[#2B7A5B] bg-[#EFF7F2] border border-[#2B7A5B]/25 rounded-full hover:bg-[#E1F1E7] disabled:opacity-50 cursor-pointer"
            >
              Simulate Normal Recovery
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowHardwareSpec((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#8A6A9E] hover:text-[#6E5184] cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
              {showHardwareSpec
                ? 'Hide ESP32 / Arduino Hardware Contract'
                : 'View ESP32 / Arduino Future Integration Contract'}
            </button>

            {showHardwareSpec && (
              <div className="mt-2 rounded-2xl bg-[#FAF6F0] border border-[#1E1B1A]/10 text-[#1E1B1A] p-3 text-[11px] font-mono overflow-x-auto">
                <p className="text-[#6E655F] mb-1">
                  Ready for normalizeHardwarePayload() → dataSource: &apos;actual_sensor&apos;
                </p>
                <pre>{`{
  "deviceId": "ESP32-BLR01-ENV01",
  "branchId": "${targetBranchId || 'BLR-01'}",
  "sensorType": "temperature",
  "value": 24.6,
  "unit": "°C"
}`}</pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
