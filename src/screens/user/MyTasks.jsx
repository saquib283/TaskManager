import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { Provider as PaperProvider, useTheme as usePaperTheme } from 'react-native-paper';
import Icon from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import DatePicker from 'react-native-date-picker';
import { useTheme } from '../../hooks/useTheme';
import TaskItem from './components/TaskItems'; 
import { STATUS, normalizeStatus, statusLabel } from '../../utils/statusUtils';
import TaskFormModal from '../../components/tasks/TaskFormModal';

const TasksScreen = () => {
  const theme = useTheme();
  const paperTheme = usePaperTheme();
  const styles = createStyles(theme, paperTheme);
  const [user, setUser] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [statusFilter, setStatusFilter] = useState(STATUS.PENDING);
  const statusFilters = useMemo(() => ([
    { value: STATUS.PENDING, label: statusLabel(STATUS.PENDING), icon: 'pause-circle-outline' },
    { value: STATUS.IN_PROGRESS, label: statusLabel(STATUS.IN_PROGRESS), icon: 'time-outline' },
    { value: STATUS.COMPLETED, label: statusLabel(STATUS.COMPLETED), icon: 'checkmark-circle-outline' },
  ]), []);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [currentTask, setCurrentTask] = useState(null);
  const [taskFormInitialValues, setTaskFormInitialValues] = useState({});
  const [deadlineModalVisible, setDeadlineModalVisible] = useState(false);
  const [taskToEditDeadline, setTaskToEditDeadline] = useState(null);
  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  });

  useEffect(() => {
    const currentUser = auth().currentUser;
    if (currentUser) {
      setUser(currentUser);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoading(true);

    const subscriber = firestore()
      .collection('tasks')
      .where('createdBy', '==', user.uid)
      .onSnapshot(snapshot => {
        const userTasks = snapshot.docs.map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            taskId: doc.id,
            ...data,
            status: normalizeStatus(data.status),
          };
        }).sort((a, b) => {
          const createdA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
          const createdB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
          return createdB - createdA;
        });

        setTasks(userTasks);
        setLoading(false);
      }, error => {
        console.error("Error fetching tasks: ", error);
        Alert.alert("Error", "Could not fetch tasks.");
        setLoading(false);
      });

    return () => subscriber();
  }, [user]);

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => normalizeStatus(task.status) === statusFilter);
  }, [tasks, statusFilter]);

  const getEmptyMessage = () => {
    if (tasks.length === 0) {
      return "You haven't created any tasks yet. Tap '+' to add one!";
    }

    switch (statusFilter) {
      case STATUS.PENDING:
        return 'No pending tasks at the moment.';
      case STATUS.IN_PROGRESS:
        return 'Move a task into progress to track it here.';
      case STATUS.COMPLETED:
        return 'Complete a task to celebrate it in this list.';
      default:
        return 'No tasks found for this filter.';
    }
  };

  const handleTaskFormSubmit = async ({ title, description, deadline: selectedDeadline, remark, workLocation }) => {
    if (!user) {
      Alert.alert("Error", "You must be signed in to manage tasks.");
      return false;
    }

    const now = firestore.Timestamp.now();

    if (!isEditing) {
      const taskRef = firestore().collection('tasks').doc();
      const payload = {
        title,
        description,
        status: STATUS.PENDING,
        assignedBy: user.uid,
        assignedTo: user.uid,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
        deadline: firestore.Timestamp.fromDate(selectedDeadline),
        reminder: null,
        remarks: remark
          ? [{
              text: remark,
              addedBy: user.uid,
              timestamp: now,
            }]
          : [],
        taskId: taskRef.id,
        id: taskRef.id,
        workLocation: workLocation || 'wfh',
      };

      try {
        await taskRef.set(payload);
        setDeadline(selectedDeadline);
        return true;
      } catch (error) {
        console.error(error);
        Alert.alert("Error", "Failed to create task.");
        return false;
      }
    }

    if (!currentTask) {
      Alert.alert("Error", "No task selected for update.");
      return false;
    }

    const taskId = currentTask.taskId || currentTask.id;
    if (!taskId) {
      Alert.alert("Error", "Unable to determine which task to update.");
      return false;
    }

    const updates = {
      title,
      description,
      deadline: firestore.Timestamp.fromDate(selectedDeadline),
      updatedAt: firestore.Timestamp.now(),
      workLocation: workLocation || currentTask.workLocation || 'wfh',
    };

    if (remark) {
      updates.remarks = [{
        text: remark,
        addedBy: user.uid,
        timestamp: now,
      }, ...(currentTask.remarks || [])];
    }

    try {
      await firestore().collection('tasks').doc(taskId).update(updates);
      setDeadline(selectedDeadline);
      return true;
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Failed to update task.");
      return false;
    }
  };

  const handleUpdateDeadline = async (newDate) => {
    if (!taskToEditDeadline) return;
    const taskId = taskToEditDeadline.taskId || taskToEditDeadline.id;
    if (!taskId) return;

    try {
      await firestore().collection('tasks').doc(taskId).update({
        deadline: firestore.Timestamp.fromDate(newDate),
        updatedAt: firestore.Timestamp.now(),
      });
      setTaskToEditDeadline(null);
      setDeadlineModalVisible(false);
    } catch (error) {
      console.error("Error updating deadline: ", error);
      Alert.alert("Error", "Failed to update task deadline.");
    }
  };


  const handleDeleteTask = (taskId) => {
    Alert.alert(
      "Delete Task",
      "Are you sure you want to delete this task? This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await firestore().collection('tasks').doc(taskId).delete();
            } catch (error) {
              console.error("Error deleting task: ", error);
              Alert.alert("Error", "Failed to delete task.");
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const handleStatusChange = async (taskId, nextStatus) => {
    if (!user) return;
    const targetStatus = normalizeStatus(nextStatus);

    try {
      await firestore()
        .collection('tasks')
        .doc(taskId)
        .update({
          status: targetStatus,
          updatedAt: firestore.Timestamp.now(),
        });
    } catch (error) {
      console.error("Error updating status: ", error);
      Alert.alert("Error", "Failed to update task status.");
    }
  };

  const openCreateModal = () => {
    setIsEditing(false);
    setCurrentTask(null);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setDeadline(tomorrow);
    setTaskFormInitialValues({
      title: '',
      description: '',
      deadline: tomorrow,
      remark: '',
      workLocation: 'wfh',
    });
    setModalVisible(true);
  };

  const openEditModal = (task) => {
    setIsEditing(true);
    setCurrentTask(task);
    const existingDeadline = task.deadline?.toDate?.() || new Date();
    setTaskFormInitialValues({
      title: task.title || '',
      description: task.description || '',
      deadline: existingDeadline,
      remark: '',
      workLocation: task.workLocation || 'wfh',
    });
    setModalVisible(true);
  };

  const openDeadlinePickerForTask = (task) => {
    setTaskToEditDeadline(task);
    setDeadline(task.deadline?.toDate() || new Date());
    setDeadlineModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setIsEditing(false);
    setCurrentTask(null);
    setTaskToEditDeadline(null);
    setTaskFormInitialValues({});
  };

  const emptyIconName =
    statusFilter === STATUS.PENDING
      ? 'alert-circle-outline'
      : statusFilter === STATUS.IN_PROGRESS
        ? 'time-outline'
        : 'checkmark-done-outline';

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  const emptyMessage = getEmptyMessage();

  return (
    <PaperProvider theme={paperTheme}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.innerContainer}>
          <Text style={styles.header}>Working Tasks</Text>

          <View style={styles.filterRow}>
            {statusFilters.map(filter => {
              const active = statusFilter === filter.value;
              return (
                <View key={filter.value} style={styles.statusFilterChip}>
                  <TouchableOpacity
                    style={[
                      styles.statusFilterButton,
                      active ? styles.statusFilterButtonActive : styles.statusFilterButtonInactive,
                    ]}
                    activeOpacity={0.9}
                    onPress={() => setStatusFilter(filter.value)}
                    accessibilityRole="button"
                    accessibilityLabel={`${filter.label} tasks`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.statusFilterText,
                        { color: active ? '#fff' : theme.colors.text },
                      ]}
                    >
                      {filter.label}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          <FlatList
            style={{ marginBottom: 60 }}
            data={filteredTasks}
            keyExtractor={(item) => item.taskId || item.id}
            renderItem={({ item }) => (
              <TaskItem
                item={item}
                onEdit={openEditModal}
                onDelete={handleDeleteTask}
                onStatusChange={handleStatusChange}
                onSetDeadline={openDeadlinePickerForTask}
              />
            )}
            ListEmptyComponent={(
              <View style={styles.emptyStateContainer}>
                <Icon name={emptyIconName} size={44} color={theme.colors.border} />
                <Text style={styles.emptyText}>{emptyMessage}</Text>
              </View>
            )}
            contentContainerStyle={{ paddingBottom: 120 }}
          />
        </View>

        <TouchableOpacity style={styles.fab} onPress={openCreateModal}>
          <Icon name="add" size={30} color="#FFFFFF" />
        </TouchableOpacity>

        <TaskFormModal
          visible={modalVisible}
          onDismiss={closeModal}
          onSubmit={handleTaskFormSubmit}
          modalTitle={isEditing ? 'Edit Task' : 'Create New Task'}
          submitLabel={isEditing ? 'Update Task' : 'Save Task'}
          includeRemarks
          initialValues={taskFormInitialValues}
          extraContent={
            isEditing && currentTask?.remarks?.length
              ? (
                <View style={styles.existingRemarksContainer}>
                  <Text style={styles.existingRemarksTitle}>
                    Existing Remarks ({currentTask.remarks.length})
                  </Text>
                  {currentTask.remarks.slice(0, 3).map((item, index) => (
                    <Text
                      key={index}
                      style={styles.existingRemarkText}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {index === 0 ? 'LATEST' : `#${index + 1}`} : {item.text}
                    </Text>
                  ))}
                </View>
              )
              : null
          }
        />

        <DatePicker
          modal
          open={deadlineModalVisible}
          date={deadline}
          onConfirm={(date) => {
            setDeadlineModalVisible(false);
            handleUpdateDeadline(date);
          }}
          onCancel={() => {
            setTaskToEditDeadline(null);
            setDeadlineModalVisible(false);
          }}
          minimumDate={new Date()}
          mode="datetime"
          title={`Set New Deadline for "${taskToEditDeadline?.title || 'Task'}"`}
          textColor={theme.colors.text}
        />

      </SafeAreaView>
    </PaperProvider>
  );
};


const createStyles = (theme, paperTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background, },
  innerContainer: { flex: 1, paddingHorizontal: 18, paddingVertical: 0, },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },

  header: {
    fontSize: 28,
    fontFamily: 'Poppins',
    color: theme.colors.text,
    marginBottom: 18,
    marginTop: 12,
    fontWeight: '600',
    letterSpacing: 0.25,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.dark ? '#111a2d' : '#eef2fb',
    borderRadius: 18,
    paddingHorizontal:2,
    paddingVertical: 2,
    marginBottom: 22,
  },
  statusFilterChip: {
    flex: 0,
    marginHorizontal: 2,
  },
  statusFilterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    width: 104,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,35,75,0.08)',
    backgroundColor: theme.dark ? '#101a2d' : '#ffffff',
    shadowColor: '#000',
    shadowOpacity: theme.dark ? 0.18 : 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 6,
    elevation: 2,
    paddingHorizontal: 14,
  },
  statusFilterButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: 'rgba(255,255,255,0.32)',
    shadowColor: theme.colors.primary,
    shadowOpacity: 0.28,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 12,
    elevation: 6,
  },
  statusFilterButtonInactive: {
    backgroundColor: theme.dark ? '#121e33' : '#ffffff',
  },
  statusFilterIcon: {
    marginRight: 8,
  },
  statusFilterText: {
    fontFamily: 'Poppins',
    fontWeight: '600',
    fontSize: 14,
    letterSpacing: 0.25,
    textAlign: 'center',
    flexShrink: 1,
  },

  emptyText: { textAlign: 'center', marginTop: 16, color: theme.colors.text, fontSize: 16, fontFamily: 'Poppins' },
  emptyStateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },

  fab: {
    position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center',
    right: 20, bottom: 90, backgroundColor: theme.colors.primary, borderRadius: 28, elevation: 8,
  },

  existingRemarksContainer: {
    width: '100%',
    marginTop: 8,
    padding: 12,
    backgroundColor: theme.dark ? 'rgba(255,255,255,0.03)' : '#f5f6fb',
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.primary,
    marginBottom: 18,
  },
  existingRemarksTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
    fontFamily: 'Poppins',
    letterSpacing: 0.2,
  },
  existingRemarkText: {
    fontSize: 13,
    color: theme.dark ? '#cbd5f5' : '#475569',
    marginBottom: 4,
    fontFamily: 'Poppins',
  },
});

export default TasksScreen;
