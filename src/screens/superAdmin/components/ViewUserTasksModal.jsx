import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Dimensions,
  ScrollView,
  Image,
  Modal as RNModal,
} from 'react-native';
import { Modal, Portal } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import TaskCard from '../../../components/tasks/TaskCard';
import { STATUS, normalizeStatus } from '../../../utils/statusUtils';

const { width } = Dimensions.get('window');

const STATUS_FILTERS = [
    { key: 'all', label: 'All' },
    { key: STATUS.PENDING, label: 'Pending' },
    { key: STATUS.IN_PROGRESS, label: 'In Progress' },
    { key: STATUS.COMPLETED, label: 'Completed' },
    { key: 'overdue', label: 'Overdue' },
];

const getFilterLabel = (key) => STATUS_FILTERS.find(option => option.key === key)?.label || 'All';

const FieldProofPreview = ({ task, theme }) => {
    const [previewUri, setPreviewUri] = useState(null);
    const proofs = Array.isArray(task?.fieldProof) ? task.fieldProof : [];
    const isFieldWork = String(task?.workLocation || '').toLowerCase() === 'field';
    if (!isFieldWork || proofs.length === 0) return null;

    return (
        <>
            <View style={styles.proofSection}>
                <Text style={[styles.proofTitle, { color: theme.colors.text + 'AA' }]}>Field Proof</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.proofRow}>
                    {proofs.map((proof, index) => {
                        const uri = proof?.url || proof?.path;
                        if (!uri) return null;
                        return (
                            <Pressable key={`${task.taskId || task.id}-proof-${index}`} onPress={() => setPreviewUri(uri)}>
                                <Image
                                    source={{ uri }}
                                    style={styles.proofImage}
                                />
                            </Pressable>
                        );
                    })}
                </ScrollView>
            </View>
            <RNModal
                visible={!!previewUri}
                transparent
                animationType="fade"
                onRequestClose={() => setPreviewUri(null)}
            >
                <Pressable style={styles.previewBackdrop} onPress={() => setPreviewUri(null)}>
                    {previewUri ? (
                        <Image
                            source={{ uri: previewUri }}
                            style={styles.previewImage}
                        />
                    ) : null}
                </Pressable>
            </RNModal>
        </>
    );
};

const ViewUserTasksModal = ({ isVisible, onDismiss, user, theme }) => {
  const [loading, setLoading] = useState(true);
  const [userTasks, setUserTasks] = useState([]);
  const [assignedTasks, setAssignedTasks] = useState([]);
  const [personalFilter, setPersonalFilter] = useState('all');
  const [assignedFilter, setAssignedFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('working');

    useEffect(() => {
        if (isVisible) {
            setPersonalFilter('all');
            setAssignedFilter('all');
            setActiveTab('working');
        }
    }, [isVisible]);

    const coerceDate = (value) => {
        if (!value) return null;
        if (typeof value.toDate === 'function') return value.toDate();
        if (value instanceof Date) return value;
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    };

    const isTaskOverdue = useCallback((task) => {
        const deadline = coerceDate(task?.deadline);
        if (!deadline) return false;
        if (normalizeStatus(task?.status) === STATUS.COMPLETED) return false;
        return deadline < new Date();
    }, []);

    useEffect(() => {
        if (!user || !isVisible) return;

        const fetchTasks = async () => {
            try {
                setLoading(true);
                const personalSnap = await firestore()
                    .collection('tasks')
                    .where('createdBy', '==', user.uid)
                    .get();
                const personal = personalSnap.docs.map(doc => {
                    const data = doc.data();
                    return { id: doc.id, ...data, status: normalizeStatus(data.status) };
                });
                setUserTasks(personal);

                const taskSnap = await firestore()
                    .collection('tasks')
                    .where('assignedTo', '==', user.uid)
                    .get();

                const assigned = taskSnap.docs.map(doc => {
                    const data = doc.data();
                    return { id: doc.id, ...data, status: normalizeStatus(data.status) };
                });
                setAssignedTasks(assigned);

            } catch (err) {
                console.error("Error fetching user tasks:", err);
            } finally {
                setLoading(false);
            }
        };

        fetchTasks();
    }, [user, isVisible]);

    const filteredPersonalTasks = useMemo(() => {
        if (personalFilter === 'all') return userTasks;
        if (personalFilter === 'overdue') return userTasks.filter(isTaskOverdue);
        return userTasks.filter(task => normalizeStatus(task?.status) === personalFilter);
    }, [userTasks, personalFilter, isTaskOverdue]);

    const filteredAssignedTasks = useMemo(() => {
        if (assignedFilter === 'all') return assignedTasks;
        if (assignedFilter === 'overdue') return assignedTasks.filter(isTaskOverdue);
        return assignedTasks.filter(task => normalizeStatus(task?.status) === assignedFilter);
    }, [assignedTasks, assignedFilter, isTaskOverdue]);

    const renderStatusFilters = (selectedFilter, onSelect) => (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
            {STATUS_FILTERS.map(({ key, label }) => {
                const isActive = selectedFilter === key;
                const activeTextColor = theme.dark ? theme.colors.background : '#fff';
                return (
                    <Pressable
                        key={key}
                        onPress={() => onSelect(key)}
                        style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: theme.colors.primary,
                            marginRight: 8,
                            marginBottom: 8,
                            backgroundColor: isActive ? theme.colors.primary : theme.colors.card,
                        }}
                    >
                        <Text style={{ color: isActive ? activeTextColor : theme.colors.text, fontWeight: '600' }}>
                            {label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );

  return (
    <Portal>
      <Modal
        visible={isVisible}
        onDismiss={onDismiss}
        contentContainerStyle={{
          backgroundColor: theme.colors.card,
          margin: 16,
          borderRadius: 16,
          padding: 16,
          maxHeight: '85%',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Ionicons name="briefcase-outline" size={20} color={theme.colors.primary} style={{ marginRight: 8 }} />
          <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 18 }}>
            {user?.name || user?.email || 'User'}
          </Text>
        </View>

        {loading ? (
          <View style={{ alignItems: 'center', paddingVertical: 24 }}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
            <View style={[styles.tabRow, { backgroundColor: theme.colors.card + '20' }]}>
              {[
                { key: 'working', label: 'Working Tasks' },
                { key: 'assigned', label: 'Assigned Tasks' },
              ].map(tab => {
                const isActive = activeTab === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => setActiveTab(tab.key)}
                    style={[
                      styles.tabButton,
                      {
                        borderColor: isActive ? theme.colors.primary : theme.colors.border,
                        backgroundColor: isActive ? theme.colors.primary : theme.colors.card,
                      },
                    ]}
                  >
                    <Text style={[styles.tabButtonText, { color: isActive ? '#fff' : theme.colors.text }]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {activeTab === 'working' ? (
              <>
                {renderStatusFilters(personalFilter, setPersonalFilter)}
                {filteredPersonalTasks.length === 0 ? (
                  <Text style={{ color: theme.colors.text + 'AA', paddingVertical: 12, textAlign: 'center' }}>
                    {personalFilter === 'all'
                      ? 'No personal tasks created by this user.'
                      : `No personal tasks with status ${getFilterLabel(personalFilter)}.`}
                  </Text>
                ) : (
                  filteredPersonalTasks.map(task => (
                    <TaskCard
                      key={`personal-${task.id || task.taskId}`}
                      task={task}
                      theme={theme}
                      renderFooter={() => <FieldProofPreview task={task} theme={theme} />}
                    />
                  ))
                )}
              </>
            ) : (
              <>
                {renderStatusFilters(assignedFilter, setAssignedFilter)}
                {filteredAssignedTasks.length === 0 ? (
                  <Text style={{ color: theme.colors.text + 'AA', paddingVertical: 12, textAlign: 'center' }}>
                    {assignedFilter === 'all'
                      ? 'No tasks assigned to this user by others.'
                      : `No assigned tasks with status ${getFilterLabel(assignedFilter)}.`}
                  </Text>
                ) : (
                  filteredAssignedTasks.map(task => (
                    <TaskCard
                      key={`assigned-${task.id || task.taskId}`}
                      task={task}
                      theme={theme}
                      renderFooter={() => <FieldProofPreview task={task} theme={theme} />}
                    />
                  ))
                )}
              </>
            )}
          </ScrollView>
        )}
      </Modal>
    </Portal>
  );
};

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    marginBottom: 16,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
  },
  tabButtonText: {
    fontWeight: '600',
    fontSize: 14,
    fontFamily: 'Poppins',
    letterSpacing: 0.2,
  },
  proofSection: {
    marginTop: 8,
  },
  proofTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  proofRow: {
    flexDirection: 'row',
  },
  proofImage: {
    width: width * 0.3,
    height: width * 0.2,
    borderRadius: 12,
    marginRight: 8,
    backgroundColor: '#1f29371a',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  previewImage: {
    width: '100%',
    height: '70%',
    borderRadius: 16,
    resizeMode: 'contain',
  },
});

export default ViewUserTasksModal;

