import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Dimensions, TouchableOpacity, Pressable, ActivityIndicator } from 'react-native';
import { Portal, Modal, Card, Text, IconButton, TextInput, Menu, Button } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import { normalizeStatus, STATUS } from '../utils/statusUtils';
import { useTheme } from "../hooks/useTheme";

const { height, width } = Dimensions.get('window');

const PremiumTasksModal = ({ visible, onDismiss, selectedUser }) => {
    const [remarkModalVisible, setRemarkModalVisible] = useState(false);
    const [remarkText, setRemarkText] = useState('');
    const [currentTaskId, setCurrentTaskId] = useState(null);
    const [menuVisible, setMenuVisible] = useState(null);
    const [allTasks, setAllTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [personalFilter, setPersonalFilter] = useState('all');
    const [assignedFilter, setAssignedFilter] = useState('all');

    // Use the theme context provided by the user
    const theme = useTheme();

    // --- Utility Functions ---

    const deleteTask = async (taskId) => {
        await firestore().collection('tasks').doc(taskId).delete();
        setAllTasks(prev => prev.filter(task => task.taskId !== taskId));
    };

    const openAddRemark = (taskId) => {
        setCurrentTaskId(taskId);
        setRemarkText('');
        setRemarkModalVisible(true);
    };

    const saveRemark = async () => {
        if (!remarkText) return;
        const taskRef = firestore().collection('tasks').doc(currentTaskId);
        const taskDoc = await taskRef.get();
        const newRemark = { text: remarkText, createdAt: firestore.FieldValue.serverTimestamp() };
        const prevRemarks = taskDoc.data().remarks || [];
        const updatedRemarks = [newRemark, ...prevRemarks];

        await taskRef.update({ remarks: updatedRemarks, updatedAt: firestore.FieldValue.serverTimestamp() });
        setAllTasks(prev => prev.map(task =>
            task.taskId === currentTaskId ? { ...task, remarks: updatedRemarks } : task
        ));
        setRemarkText('');
        setRemarkModalVisible(false);
    };

    const updateStatus = async (taskId, newStatus) => {
        const normalizedStatus = normalizeStatus(newStatus);
        const taskRef = firestore().collection('tasks').doc(taskId);
        await taskRef.update({ status: normalizedStatus, updatedAt: firestore.FieldValue.serverTimestamp() });

        setAllTasks(prev => prev.map(task =>
            task.taskId === taskId ? { ...task, status: normalizedStatus } : task
        ));

        setMenuVisible(null);
    };

    // HARDCODED STATUS COLORS (since the theme object cannot be extended)
    const statusColors = {
        pending: '#FFB300',      // Warning/Amber
        inprogress: '#2196F3',   // Info/Blue
        completed: '#4CAF50',    // Success/Green
        rejected: '#FF3B30',
        error: '#FF3B30',        // Error/Red for overdue/delete
        textSecondary: theme.dark ? '#9CA3AF' : '#6B7280',
        backgroundVariant: theme.dark ? '#374151' : '#E5E7EB',
        default: theme.colors.primary,
    };

    const STATUS_FILTERS = [
        { key: 'all', label: 'All' },
        { key: STATUS.PENDING, label: 'Pending' },
        { key: STATUS.IN_PROGRESS, label: 'In Progress' },
        { key: STATUS.COMPLETED, label: 'Completed' },
        { key: 'overdue', label: 'Overdue' },
    ];

    const getFilterLabel = (key) => STATUS_FILTERS.find(option => option.key === key)?.label || 'All';

    const statusOptions = [STATUS.PENDING, STATUS.IN_PROGRESS, STATUS.COMPLETED];

    useEffect(() => {
        if (visible) {
            setPersonalFilter('all');
            setAssignedFilter('all');
        }
    }, [visible]);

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
        if (!visible || !selectedUser?.uid) return;

        setLoading(true);
        const unsubscribe = firestore()
            .collection('tasks')
            .where('assignedTo', '==', selectedUser.uid)
            .onSnapshot(
                snapshot => {
                    const tasks = snapshot.docs.map(doc => ({
                        taskId: doc.id,
                        ...doc.data(),
                    }));
                    setAllTasks(tasks);
                    setLoading(false);
                },
                () => setLoading(false)
            );

        return () => unsubscribe();
    }, [visible, selectedUser?.uid]);

    const selfAssignedTasks = useMemo(() => {
        if (!selectedUser?.uid) return [];
        return allTasks.filter(task => task?.assignedBy && task.assignedBy === selectedUser.uid);
    }, [allTasks, selectedUser?.uid]);

    const delegatedTasks = useMemo(() => {
        if (!selectedUser?.uid) return allTasks;
        return allTasks.filter(task => !task?.assignedBy || task.assignedBy !== selectedUser.uid);
    }, [allTasks, selectedUser?.uid]);

    const filteredPersonalTasks = useMemo(() => {
        if (personalFilter === 'all') return selfAssignedTasks;
        if (personalFilter === 'overdue') return selfAssignedTasks.filter(isTaskOverdue);
        return selfAssignedTasks.filter(task => normalizeStatus(task?.status) === personalFilter);
    }, [selfAssignedTasks, personalFilter, isTaskOverdue]);

    const filteredAssignedTasks = useMemo(() => {
        if (assignedFilter === 'all') return delegatedTasks;
        if (assignedFilter === 'overdue') return delegatedTasks.filter(isTaskOverdue);
        return delegatedTasks.filter(task => normalizeStatus(task?.status) === assignedFilter);
    }, [delegatedTasks, assignedFilter, isTaskOverdue]);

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

    const renderTaskCard = (task) => {
        const taskKey = task?.taskId || task?.id;
        const statusKey = normalizeStatus(task?.status);
        const statusColor = statusColors[statusKey] || statusColors.default;
        const deadlineDate = coerceDate(task?.deadline);
        const overdue = isTaskOverdue(task);

        return (
            <View key={taskKey} style={styles.taskContainer}>
                <Card
                    style={[
                        styles.taskCard,
                        {
                            backgroundColor: theme.colors.background,
                            shadowColor: theme.dark ? '#FFFFFF' : '#000000',
                            shadowOpacity: theme.dark ? 0.2 : 0.08,
                            borderColor: overdue ? statusColors.error : 'transparent',
                            borderWidth: 1,
                        },
                    ]}
                >
                    <Card.Content style={styles.cardInnerContent}>
                        <View style={styles.taskHeader}>
                            <Text style={[styles.taskTitle, { color: theme.colors.text }]} numberOfLines={1}>
                                {task?.title || 'Untitled Task'}
                            </Text>
                            <Menu
                                visible={menuVisible === taskKey}
                                onDismiss={() => setMenuVisible(null)}
                                anchor={
                                    <TouchableOpacity
                                        style={[styles.statusContainer, { backgroundColor: statusColors.backgroundVariant }]}
                                        onPress={() => setMenuVisible(taskKey)}
                                    >
                                        <Ionicons name="ellipse" size={10} color={statusColor} style={{ marginRight: 4 }} />
                                        <Text style={{ fontSize: 13, color: statusColor, fontWeight: '700' }}>
                                            {statusKey.toUpperCase()}
                                        </Text>
                                        <Ionicons name="chevron-down" size={14} color={statusColors.textSecondary} style={{ marginLeft: 4 }} />
                                    </TouchableOpacity>
                                }
                            >
                                {statusOptions.map((status) => {
                                    const optionKey = normalizeStatus(status);
                                    return (
                                        <Menu.Item
                                            key={status}
                                            onPress={() => updateStatus(taskKey, status)}
                                            title={optionKey.toUpperCase()}
                                            leadingIcon={() => (
                                                <Ionicons name="ellipse" size={12} color={statusColors[optionKey] || statusColors.default} />
                                            )}
                                            style={{ backgroundColor: theme.colors.card }}
                                            titleStyle={{ color: theme.colors.text }}
                                        />
                                    );
                                })}
                            </Menu>
                        </View>

                        {task?.description ? (
                            <View style={styles.rowDetail}>
                                <Text style={[styles.detailText, { color: statusColors.textSecondary, flexShrink: 1 }]}>
                                    {task.description}
                                </Text>
                            </View>
                        ) : null}

                        <View style={styles.rowDetail}>
                            <Ionicons
                                name="time-outline"
                                size={16}
                                color={overdue ? statusColors.error : statusColors.textSecondary}
                                style={{ marginRight: 6 }}
                            />
                            <Text style={{ color: overdue ? statusColors.error : statusColors.textSecondary, fontSize: 13, fontWeight: '500' }}>
                                {deadlineDate ? deadlineDate.toLocaleDateString() : 'No Deadline'}
                            </Text>
                            {overdue && (
                                <Text style={[styles.overdueTag, { backgroundColor: statusColors.error, color: '#FFFFFF' }]}>
                                    OVERDUE
                                </Text>
                            )}
                        </View>

                        {task?.remarks?.length > 0 && (
                            <View style={styles.remarksWrapper}>
                                <Ionicons name="chatbubble-ellipses-outline" size={16} color={theme.colors.primary} style={{ marginRight: 6 }} />
                                <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: '600' }}>Remarks:</Text>
                                {task.remarks.slice(0, 1).map((remark, index) => {
                                    const text = typeof remark === 'string' ? remark : remark?.text ?? '';
                                    return (
                                        <Text key={index} style={[styles.remarkText, { color: statusColors.textSecondary }]}>
                                            {text}
                                        </Text>
                                    );
                                })}
                            </View>
                        )}

                        <View style={[styles.actionsRow, { borderTopColor: theme.colors.border }]}>
                            <Button
                                mode="outlined"
                                onPress={() => openAddRemark(task.taskId)}
                                icon="comment-plus-outline"
                                labelStyle={styles.actionButtonText}
                                textColor={theme.colors.primary}
                                style={[styles.actionButton, { borderColor: theme.colors.primary, borderWidth: 1 }]}
                            >
                                Remark
                            </Button>
                            <Button
                                mode="outlined"
                                onPress={() => deleteTask(taskKey)}
                                icon="trash-can-outline"
                                labelStyle={styles.actionButtonText}
                                textColor={statusColors.error}
                                style={[styles.actionButton, { borderColor: statusColors.error, borderWidth: 1 }]}
                            >
                                Delete
                            </Button>
                        </View>
                    </Card.Content>
                </Card>
            </View>
        );
    };

    const renderTaskSection = ({
        title,
        tasks,
        filterValue,
        onFilterChange,
        emptyAllMessage,
        emptyFilteredMessage,
    }) => (
        <View style={{ marginBottom: 24 }}>
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>{title}</Text>
            {renderStatusFilters(filterValue, onFilterChange)}
            {tasks.length === 0 ? (
                <Text style={[styles.emptyText, { color: theme.colors.text + 'AA' }]}>
                    {filterValue === 'all' ? emptyAllMessage : emptyFilteredMessage(getFilterLabel(filterValue))}
                </Text>
            ) : (
                tasks.map(renderTaskCard)
            )}
        </View>
    );

    // --- Component JSX (Modernized UI with strict theme usage) ---

    return (
        <Portal>
            <Modal
                visible={visible}
                onDismiss={onDismiss}
                contentContainerStyle={[
                    styles.modalContent,
                    // Use theme.colors.card for the modal background
                    { backgroundColor: theme.colors.card, maxHeight: height * 0.9 }
                ]}
            >
                {/* Close Button at Top Right */}
                <IconButton
                    icon="close"
                    // Using inferred secondary color for close button
                    iconColor={statusColors.textSecondary}
                    size={28}
                    style={styles.closeButton}
                    onPress={onDismiss}
                />

                {/* Header */}
                <View style={styles.headerRow}>
                    <Ionicons name="briefcase-outline" size={24} color={theme.colors.primary} style={{ marginRight: 8 }} />
                    <Text style={[styles.headerText, { color: theme.colors.text }]}>
                        {selectedUser?.name}'s Tasks
                    </Text>
                </View>

                {/* Task List Scroll View */}
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{ paddingVertical: 10 }}
                >
                    {loading ? (
                        <View style={styles.loadingContainer}>
                            <ActivityIndicator size="large" color={theme.colors.primary} />
                        </View>
                    ) : (
                        <>
                            {renderTaskSection({
                                title: 'Working Tasks (Self-assigned)',
                                tasks: filteredPersonalTasks,
                                filterValue: personalFilter,
                                onFilterChange: setPersonalFilter,
                                emptyAllMessage: 'No self-assigned tasks for this user.',
                                emptyFilteredMessage: (label) => `No self-assigned tasks with status ${label}.`,
                            })}
                            {renderTaskSection({
                                title: 'Assigned Tasks (Delegated to User)',
                                tasks: filteredAssignedTasks,
                                filterValue: assignedFilter,
                                onFilterChange: setAssignedFilter,
                                emptyAllMessage: 'No tasks assigned to this user by others.',
                                emptyFilteredMessage: (label) => `No assigned tasks with status ${label}.`,
                            })}
                        </>
                    )}
                </ScrollView>

                {/* Add Remark Modal */}
                <Portal>
                    <Modal
                        visible={remarkModalVisible}
                        onDismiss={() => setRemarkModalVisible(false)}
                        contentContainerStyle={[styles.remarkModalContent, { backgroundColor: theme.colors.card }]}
                    >
                        <Text style={[styles.remarkModalHeader, { color: theme.colors.text }]}>Add Task Remark</Text>
                        <TextInput
                            placeholder="Enter your remark..."
                            placeholderTextColor={statusColors.textSecondary}
                            value={remarkText}
                            onChangeText={setRemarkText}
                            mode="outlined"
                            multiline
                            numberOfLines={4}
                            theme={{ colors: { primary: theme.colors.primary, background: theme.colors.background } }}
                            style={[styles.remarkInput]}
                        />

                        <Button
                            mode='contained'
                            onPress={saveRemark}
                            buttonColor={theme.colors.primary}
                            // Using hardcoded white text for button contrast
                            labelStyle={{ color: '#FFFFFF', fontWeight: '700' }}
                            style={{ borderRadius: 12, marginTop: 10 }}
                        >
                            Save Remark
                        </Button>
                    </Modal>
                </Portal>
            </Modal>
        </Portal>
    );
};

const styles = StyleSheet.create({
    modalContent: {
        paddingHorizontal: 20,
        paddingVertical: 20,
        borderRadius: 24,
        marginHorizontal: 16,
        width: width * 0.9,
        alignSelf: 'center',
    },
    closeButton: {
        position: 'absolute',
        top: 10,
        right: 10,
        zIndex: 10,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 20,
        paddingHorizontal: 10,
    },
    headerText: {
        fontSize: 24,
        fontWeight: '800'
    },
    taskContainer: {
        marginBottom: 16,
        borderRadius: 18,
    },
    taskCard: {
        borderRadius: 18,
        elevation: 6,
        shadowOffset: { width: 0, height: 4 },
        shadowRadius: 8,
    },
    cardInnerContent: {
        paddingVertical: 15,
    },
    taskHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    taskTitle: {
        fontSize: 18,
        fontWeight: '700',
        flexShrink: 1,
        marginRight: 10,
    },
    rowDetail: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 6,
        paddingHorizontal: 2,
    },
    detailText: {
        fontSize: 14,
        fontWeight: '400',
        marginLeft: 6,
    },
    overdueTag: {
        fontSize: 10,
        fontWeight: '800',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        marginLeft: 10,
        overflow: 'hidden',
    },
    remarksWrapper: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        marginTop: 10,
        paddingHorizontal: 2,
    },
    remarkText: {
        fontSize: 13,
        marginLeft: 4,
        flexShrink: 1,
    },
    actionsRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        alignItems: 'center',
        marginTop: 15,
        borderTopWidth: 1,
        paddingTop: 10,
    },
    actionButton: {
        borderRadius: 10,
        marginLeft: 10,
        minWidth: 100,
    },
    actionButtonText: {
        fontSize: 14,
        fontWeight: '600',
    },
    statusContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 18,
    },
    remarkModalContent: {
        padding: 24,
        borderRadius: 24,
        marginHorizontal: 30,
    },
    remarkModalHeader: {
        fontSize: 20,
        fontWeight: '700',
        marginBottom: 15,
        textAlign: 'center',
    },
    remarkInput: {
        marginBottom: 15,
        borderRadius: 12,
        paddingHorizontal: 0,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '700',
        marginBottom: 8,
        paddingHorizontal: 4,
    },
    emptyText: {
        textAlign: 'center',
        fontSize: 13,
        fontStyle: 'italic',
        paddingVertical: 12,
    },
    loadingContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 40,
    }
});

export default PremiumTasksModal;
