import React from 'react';
import AssignTaskModalBase from '../../../components/tasks/AssignTaskModal';

// Adapter wrapper to reuse centralized AssignTaskModal with existing Admin AssignScreen API
const AssignTaskModal = ({
  visible,
  onDismiss,
  selectedUser,
  // Optional legacy controlled props
  taskTitle,
  setTaskTitle,
  taskDescription,
  setTaskDescription,
  taskDeadline,
  setTaskDeadline,
  onSubmit,
  // New preferred API: centralized write
  createTaskInFirestore,
  theme,
}) => {
  const setIsModalVisible = (val) => {
    if (!val) onDismiss?.();
  };

  // Bridge: if parent provided a centralized writer, use it; otherwise, adapt to legacy onSubmit
  const createTaskInFirestoreBridge = async ({ title, description, deadline }) => {
    if (typeof createTaskInFirestore === 'function') {
      return createTaskInFirestore({ title, description, deadline });
    }
    try {
      // hydrate existing controlled inputs then invoke onSubmit()
      setTaskTitle?.(title);
      setTaskDescription?.(description);
      const d = deadline?.toDate ? deadline.toDate() : deadline;
      if (d instanceof Date) setTaskDeadline?.(d);
      await onSubmit?.();
      return true;
    } catch (e) {
      return false;
    }
  };

  return (
    <AssignTaskModalBase
      isModalVisible={visible}
      setIsModalVisible={setIsModalVisible}
      assignedToId={selectedUser?.uid}
      assignedToName={selectedUser?.name || selectedUser?.email || 'User'}
      createTaskInFirestore={createTaskInFirestoreBridge}
      theme={theme}
    />
  );
};

export default AssignTaskModal;
