import React from 'react';
import { useAssistant } from '../../../backend/context/AssistantContext';

const AssistantWidget = React.lazy(() => import('./AssistantWidget'));

const AssistantContainer: React.FC = () => {
  const { isOpen, closeAssistant } = useAssistant();

  return isOpen ? (
    <React.Suspense fallback={null}>
      <AssistantWidget onClose={closeAssistant} />
    </React.Suspense>
  ) : null;
};

export default AssistantContainer;
