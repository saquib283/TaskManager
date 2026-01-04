import React from 'react';
import { Alert } from 'react-native';
import firestore from '@react-native-firebase/firestore';
import { STATUS } from '../../utils/statusUtils';
import TaskFormModal from './TaskFormModal';

const AssignTaskModal = ({
  isModalVisible,
  setIsModalVisible,
  assignedToId,
  assignedToName,
  createTaskInFirestore,
}) => {
  const handleSubmit = async ({ title, description, deadline, workLocation }) => {
    if (!assignedToId) {
      Alert.alert('Cannot assign task', 'No recipient selected for this task.');
      return false;
    }
    if (!deadline) {
      Alert.alert('Missing deadline', 'Please choose a deadline for this task.');
      return false;
    }
    if (deadline.getTime() < Date.now()) {
      Alert.alert('Invalid Deadline', 'The deadline must be in the future.');
      return false;
    }
    const taskData = {
      title: title.trim(),
      description: description.trim(),
      deadline: firestore.Timestamp.fromDate(deadline),
      assignedTo: assignedToId,
      status: STATUS.PENDING,
      remarks: [],
      workLocation: workLocation || 'wfh',
    };
    const success = await createTaskInFirestore(taskData);
    if (!success) return false;
    return true;
  };

  return (
    <TaskFormModal
      visible={isModalVisible}
      onDismiss={() => setIsModalVisible(false)}
      onSubmit={handleSubmit}
      modalTitle={`Assign Task${assignedToName ? ` to ${assignedToName}` : ''}`}
      submitLabel="Assign Task"
      initialValues={{ deadline: new Date(Date.now() + 24 * 60 * 60 * 1000) }}
      assigneeName={assignedToName}
      includeRemarks={false}
      includeWorkLocationSelection
    />
  );
};

export default AssignTaskModal;



