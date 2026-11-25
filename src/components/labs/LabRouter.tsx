import React from 'react';
import { LabId, ResearchDossierEntry, SimulationSnapshot } from '../../types/academy';
import { EcosystemLab, MathPlaygroundLab } from './EcosystemAndMathLab';
import { ArtificialNeuronLab, ActivationFunctionsLab } from './NeuronAndActivationLab';
import { NetworkAndBackpropLab } from './NetworkAndBackpropLab';
import {
  LossFunctionLab,
  OptimizerPlaygroundLab,
  TrainingAndFailureLab,
} from './LossOptimizerTrainingLab';
import {
  CnnConvolutionLab,
  RnnSequenceLab,
  TransformerAttentionLab,
  PythonCodingLab,
  SystemsAndMlopsLab,
} from './ArchitecturesAndSystemsLab';
import { ResearchLaboratory } from './ResearchLab';
import { BackpropEngineLab } from './BackpropEngineLab';
import { LstmCellLab } from './LstmCellLab';
import { HardwarePerformanceLab } from './HardwarePerformanceLab';
import { ExecutionDebuggerLab } from './ExecutionDebuggerLab';
import { AdvancedArchitecturesLab } from './AdvancedArchitecturesLab';
import { InterpretabilityLab } from './InterpretabilityLab';
import { DataEngineeringLab } from './DataEngineeringLab';
import { SimulationEngineLab } from './SimulationEngineLab';

interface LabRouterProps {
  labId: LabId;
  onSnapshotChange: (s: SimulationSnapshot) => void;
  onValidationPass?: (checkType: string) => void;
  onResearchReport?: () => void;
  onSaveDossierEntry?: (entry: ResearchDossierEntry) => void;
  savedDossier?: ResearchDossierEntry[];
  showEmbeddedPerfMetrics?: boolean;
}

export const LabRouter: React.FC<LabRouterProps> = ({
  labId,
  onSnapshotChange,
  onValidationPass,
  onResearchReport,
  onSaveDossierEntry,
  savedDossier,
  showEmbeddedPerfMetrics = true,
}) => {
  switch (labId) {
    case 'ecosystem':
      return (
        <EcosystemLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('exploration-complete')}
        />
      );
    case 'math-lab':
      return (
        <MathPlaygroundLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('exploration-complete')}
        />
      );
    case 'neuron':
      return (
        <ArtificialNeuronLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('neuron-and-gate')}
        />
      );
    case 'network-builder':
      return (
        <NetworkAndBackpropLab
          key="network-builder"
          mode="network-builder"
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
          showEmbeddedPerfMetrics={showEmbeddedPerfMetrics}
        />
      );
    case 'activations':
      return (
        <ActivationFunctionsLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('exploration-complete')}
        />
      );
    case 'forward-prop':
      return (
        <NetworkAndBackpropLab
          key="forward-prop"
          mode="forward-prop"
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
          showEmbeddedPerfMetrics={showEmbeddedPerfMetrics}
        />
      );
    case 'loss-lab':
      return (
        <LossFunctionLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('exploration-complete')}
        />
      );
    case 'backprop':
      return (
        <BackpropEngineLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
          showEmbeddedPerfMetrics={showEmbeddedPerfMetrics}
        />
      );
    case 'optimizers':
      return (
        <OptimizerPlaygroundLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('optimizer-converge')}
        />
      );
    case 'training-failure':
      return (
        <TrainingAndFailureLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'cnn-lab':
      return (
        <CnnConvolutionLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'rnn-lab':
      return <RnnSequenceLab onSnapshotChange={onSnapshotChange} />;
    case 'lstm-lab':
      return (
        <LstmCellLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'transformer-lab':
      return (
        <TransformerAttentionLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'python-lab':
      return (
        <PythonCodingLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={() => onValidationPass?.('exploration-complete')}
        />
      );
    case 'systems-mlops':
      return (
        <SystemsAndMlopsLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'hardware-lab':
      return (
        <HardwarePerformanceLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'research-lab':
      return (
        <ResearchLaboratory
          onSnapshotChange={onSnapshotChange}
          onReportGenerated={() => {
            onValidationPass?.('exploration-complete');
            onValidationPass?.('research-ablation-report');
            onResearchReport?.();
          }}
          onSaveDossierEntry={onSaveDossierEntry}
          savedDossier={savedDossier}
        />
      );
    case 'debugger-arch-lab':
      return (
        <ExecutionDebuggerLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
          showEmbeddedPerfMetrics={showEmbeddedPerfMetrics}
        />
      );
    case 'advanced-arch-lab':
      return (
        <AdvancedArchitecturesLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'interpretability-lab':
      return (
        <InterpretabilityLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'data-engineering-lab':
      return (
        <DataEngineeringLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
        />
      );
    case 'simulation-engine':
      return (
        <SimulationEngineLab
          onSnapshotChange={onSnapshotChange}
          onValidationPass={(t) => onValidationPass?.(t)}
          showEmbeddedPerfMetrics={showEmbeddedPerfMetrics}
        />
      );
    default:
      return null;
  }
};
