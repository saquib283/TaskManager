import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { Modal, Portal, Provider as PaperProvider, TextInput as PaperTextInput, Button as PaperButton, useTheme as usePaperTheme } from 'react-native-paper';
import Icon from 'react-native-vector-icons/Ionicons';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import DatePicker from 'react-native-date-picker';

import { useTheme } from '../../hooks/useTheme';
import TaskItem from '../user/components/TaskItems';
import { STATUS, normalizeStatus } from '../../utils/statusUtils';

const WORK_LOCATION_OPTIONS = [
    { value: 'wfh', label: 'Home', icon: 'home-outline' },
    { value: 'office', label: 'Office', icon: 'business-outline' },
    { value: 'field', label: 'Field', icon: 'navigate-outline' },
];

const formatDate = (date) => {
    return date.toLocaleDateString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const TasksScreen = () => {
    const theme = useTheme();
    const paperTheme = usePaperTheme();
    const styles = createStyles(theme, paperTheme);

    const [user, setUser] = useState(null);
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);

    const [modalVisible, setModalVisible] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [currentTask, setCurrentTask] = useState(null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');

    const [currentRemarksArray, setCurrentRemarksArray] = useState([]);

    const [newRemarkText, setNewRemarkText] = useState('');
    const [workLocation, setWorkLocation] = useState('wfh');
    const [inputKey, setInputKey] = useState(0);

    const [deadline, setDeadline] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return d;
    });
    const [showDatePicker, setShowDatePicker] = useState(false);

    useEffect(() => {
        const currentUser = auth().currentUser;
        if (currentUser) {
            setUser(currentUser);
        }
    }, []);

    useEffect(() => {
        if (!user) return;
        setLoading(true);

        const unsubscribe = firestore()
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

        return () => unsubscribe();
    }, [user]);

    const handleAddTask = async () => {
        if (!title.trim() || !description.trim()) {
            Alert.alert("Validation Error", "Title and description cannot be empty.");
            return;
        }

        const initialRemarks = newRemarkText.trim()
            ? [{
                text: newRemarkText.trim(),
                addedBy: user.uid,
                timestamp: firestore.Timestamp.now(),
            }]
            : [];

        const now = firestore.Timestamp.now();
        const newTask = {
            title,
            description,
            status: STATUS.PENDING,
            assignedBy: user.uid,
            assignedTo: user.uid,
            createdBy: user.uid,
            createdAt: now,
            updatedAt: now,
            deadline: firestore.Timestamp.fromDate(deadline),
            remarks: initialRemarks,
            workLocation,
        };

        try {
            const taskRef = firestore().collection('tasks').doc();
            await taskRef.set({
                ...newTask,
                taskId: taskRef.id,
                id: taskRef.id,
            });
            closeModal();
        } catch (error) {
            console.error(error);
            Alert.alert("Error", "Failed to create task.");
        }
    };

    const handleUpdateTask = async () => {
        if (!currentTask || !title.trim() || !description.trim()) {
            Alert.alert("Validation Error", "Title and description cannot be empty.");
            return;
        }
        const taskId = currentTask.taskId || currentTask.id;
        if (!taskId) {
            Alert.alert("Error", "Unable to determine which task to update.");
            return;
        }

        let remarksToSave = [...(currentTask.remarks || [])];

        if (newRemarkText.trim()) {
            const newRemark = {
                text: newRemarkText.trim(),
                addedBy: user.uid,
                timestamp: firestore.Timestamp.now(),
            };

            remarksToSave = [newRemark, ...remarksToSave];
        }

        const updatedTasks = tasks.map(task => {
            if (task.id === currentTask.id) {
                return {
                    ...task,
                    title,
                    description,
                    deadline: firestore.Timestamp.fromDate(deadline),
                    remarks: remarksToSave,
                    updatedAt: firestore.Timestamp.now(),
                    workLocation,
                };
            }
            return task;
        });

        try {
            await firestore().collection('tasks').doc(taskId).update({
                title,
                description,
                deadline: firestore.Timestamp.fromDate(deadline),
                remarks: remarksToSave,
                updatedAt: firestore.Timestamp.now(),
                workLocation,
            });
            closeModal();
        } catch (error) {
            console.error(error);
            Alert.alert("Error", "Failed to update task.");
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
        setTitle('');
        setDescription('');
        setNewRemarkText('');
        setCurrentRemarksArray([]);
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        setDeadline(tomorrow);
        setWorkLocation('wfh');
        setModalVisible(true);
        setInputKey(prev => prev + 1);
    };

    const openEditModal = (task) => {
        setIsEditing(true);
        setCurrentTask(task);
        setTitle(task.title);
        setDescription(task.description);
        setDeadline(task.deadline?.toDate() || new Date());
        setCurrentRemarksArray(task.remarks || []);
        setNewRemarkText('');
        setWorkLocation(task.workLocation || 'wfh');

        setModalVisible(true);
        setInputKey(prev => prev + 1);
    };

    const closeModal = () => {
        setModalVisible(false);
        setShowDatePicker(false);

        setNewRemarkText('');
        setCurrentRemarksArray([]);
        setWorkLocation('wfh');
    };

    if (loading) {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
            </View>
        );
    }

    return (
        <PaperProvider theme={paperTheme} >
            <SafeAreaView style={[styles.safeArea, { flex: 1 }]} >
                <View style={[styles.innerContainer, { flex: 1 }]}>
                    <Text style={styles.header}>My Personal Tasks </Text>

                    <FlatList
                        data={tasks}
                        keyExtractor={(item) => item.taskId || item.id}
                        renderItem={({ item }) => (
                            <TaskItem
                                item={item}
                                onEdit={openEditModal}
                                onDelete={handleDeleteTask}
                                onStatusChange={handleStatusChange}
                            />
                        )}
                        contentContainerStyle={{ paddingBottom: 120 }}
                        ListEmptyComponent={<Text style={styles.emptyText}>You haven't created any tasks. Tap '+' to add one!</Text>}
                    />
                </View>

                <TouchableOpacity style={styles.fab} onPress={openCreateModal}>
                    <Icon name="add" size={30} color="#FFFFFF" />
                </TouchableOpacity>

                { }
                <Portal>
                    <Modal
                        visible={modalVisible}
                        onDismiss={closeModal}
                        contentContainerStyle={[styles.modalView, { backgroundColor: theme.colors.card }]}
                    >
                        <Text style={styles.modalTitle}>{isEditing ? 'Edit Task' : 'Create New Task'}</Text>

                        <PaperTextInput
                            key={`title-${inputKey}`}
                            label="Task Title"
                            defaultValue={title}
                            onChangeText={setTitle}
                            mode="outlined"
                            style={styles.paperInput}
                            activeOutlineColor={theme.colors.border}
                            outlineColor={theme.colors.text}
                            theme={{ colors: { background: theme.colors.card } }}
                        />

                        <PaperTextInput
                            key={`desc-${inputKey}`}
                            label="Task Description"
                            defaultValue={description}
                            onChangeText={setDescription}
                            mode="outlined"
                            multiline
                            style={styles.paperInput}
                            activeOutlineColor={theme.colors.border}
                            outlineColor={theme.colors.text}
                            theme={{ colors: { background: theme.colors.card } }}
                            textColor={theme.colors.text}
                            autoCorrect={false}
                            spellCheck={false}
                        />

                        <View style={styles.workLocationSection}>
                            <Text style={[styles.sectionLabel, { color: theme.colors.text }]}>Work Location</Text>
                            <View style={styles.workLocationRow}>
                                {WORK_LOCATION_OPTIONS.map(option => {
                                    const isActive = workLocation === option.value;
                                    return (
                                        <TouchableOpacity
                                            key={option.value}
                                            onPress={() => setWorkLocation(option.value)}
                                            style={[
                                                styles.workLocationOption,
                                                {
                                                    borderColor: isActive ? theme.colors.primary : theme.colors.border,
                                                    backgroundColor: isActive ? theme.colors.primary + '22' : theme.colors.card,
                                                },
                                            ]}
                                        >
                                            <Icon
                                                name={option.icon}
                                                size={16}
                                                color={isActive ? theme.colors.primary : theme.colors.text}
                                                style={{ marginRight: 6 }}
                                            />
                                            <Text
                                                style={[
                                                    styles.workLocationOptionText,
                                                    { color: isActive ? theme.colors.primary : theme.colors.text },
                                                ]}
                                            >
                                                {option.label}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        { }
                        <TouchableOpacity style={styles.datePickerButton} onPress={() => setShowDatePicker(true)}>
                            <Text style={styles.dateLabel}>
                                <Text style={styles.dateValue}>{formatDate(deadline)}</Text>
                            </Text>
                            <Icon name="calendar-outline" size={20} color={theme.colors.text} />
                        </TouchableOpacity>

                        { }
                        <PaperTextInput
                            key={`remark-${inputKey}`}
                            label={isEditing ? "Add New Remark" : "Initial Remark (Optional)"}
                            defaultValue={newRemarkText}
                            onChangeText={setNewRemarkText}
                            mode="outlined"
                            multiline
                            numberOfLines={3}
                            style={[styles.paperInput, styles.remarksInput]}
                            activeOutlineColor={theme.colors.border}
                            outlineColor={theme.colors.text}
                            theme={{ colors: { background: theme.colors.card } }}
                        />

                        { }
                        {isEditing && currentRemarksArray.length > 0 && (
                            <View style={styles.existingRemarksContainer}>
                                <Text style={styles.existingRemarksTitle}>Existing Remarks ({currentRemarksArray.length})</Text>
                                <FlatList
                                    data={currentRemarksArray.slice(0, 3)}
                                    keyExtractor={(item, index) => index.toString()}
                                    renderItem={({ item, index }) => (
                                        <Text
                                            key={index}
                                            style={styles.existingRemarkText}
                                            numberOfLines={1}
                                            ellipsizeMode="tail"
                                        >
                                            {index === 0 ? 'LATEST' : `#${index + 1}`} : {item.text}
                                        </Text>
                                    )}
                                />
                            </View>
                        )}

                        <View style={styles.buttonRow}>
                            <PaperButton
                                mode="outlined"
                                onPress={closeModal}
                                style={styles.paperButton}
                                labelStyle={{ color: '#999' }}
                                icon="close-circle-outline"
                            >
                                Cancel
                            </PaperButton>

                            <PaperButton
                                mode="contained"
                                onPress={isEditing ? handleUpdateTask : handleAddTask}
                                style={[styles.paperButton, { backgroundColor: theme.colors.border }]}
                                icon={isEditing ? "content-save-outline" : "plus-circle-outline"}
                                textColor={theme.colors.text}
                            >
                                {isEditing ? 'Update' : 'Save'}
                            </PaperButton>
                        </View>
                    </Modal>
                </Portal>

                { }
                <DatePicker
                    modal
                    open={showDatePicker}
                    date={deadline}
                    onConfirm={(date) => {
                        setShowDatePicker(false);
                        setDeadline(date);
                    }}
                    onCancel={() => {
                        setShowDatePicker(false);
                    }}
                    minimumDate={new Date()}
                    mode="datetime"
                    title="Select Task Deadline"
                    textColor={theme.colors.text}
                />

            </SafeAreaView>
        </PaperProvider>
    );
};

const createStyles = (theme, paperTheme) => StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: theme.colors.background,
    },
    innerContainer: {

        alignContent: "space-between",
        paddingHorizontal: 12,
        paddingVertical: 0,
        backfaceVisibility: "hidden"

    },
    centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
    header: { fontSize: 28, fontWeight: 'bold', color: theme.colors.text, marginBottom: 16, marginTop: 10 },
    emptyText: { textAlign: 'center', marginTop: 50, color: theme.colors.text, fontSize: 16 },
    fab: {
        position: 'absolute',
        width: 56,
        height: 56,
        alignItems: 'center',
        justifyContent: 'center',
        right: 20,
        bottom: 90,
        backgroundColor: theme.colors.primary,
        borderRadius: 28,
        elevation: 8
    },

    modalView: {
        width: '100%',
        height: "100%",
        alignSelf: 'center',
        borderRadius: 12,
        padding: 20,
        alignItems: 'center',
        elevation: 10,
    },
    modalTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        marginBottom: 15,
        color: theme.colors.text
    },
    paperInput: {
        width: '100%',
        marginBottom: 15,
        backgroundColor: theme.colors.card,
    },
    workLocationSection: {
        marginBottom: 12,
    },
    sectionLabel: {
        fontSize: 13,
        fontWeight: '600',
        textTransform: 'uppercase',
        marginBottom: 8,
    },
    workLocationRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    workLocationOption: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderRadius: 12,
        marginHorizontal: 4,
    },
    workLocationOptionText: {
        fontWeight: '600',
    },
    datePickerButton: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 15,
        backgroundColor: theme.dark ? '#333' : '#eee',
        borderRadius: 8,
        marginBottom: 15,
    },
    dateLabel: {
        color: theme.colors.text,
        fontSize: 16,
        fontWeight: '500'
    },
    dateValue: {
        fontWeight: 'bold',
        fontSize: 16,
        color: theme.colors.text,
    },
    remarksInput: {
        minHeight: 80,
    },

    existingRemarksContainer: {
        width: '100%',
        marginTop: 5,
        padding: 10,
        backgroundColor: theme.dark ? '#222' : '#f0f0f0',
        borderRadius: 8,
        borderLeftWidth: 3,
        borderLeftColor: theme.colors.primary,
        marginBottom: 15,
        maxHeight: 150,
    },
    existingRemarksTitle: {
        fontSize: 14,
        fontWeight: 'bold',
        color: theme.colors.text,
        marginBottom: 5,
        borderBottomWidth: 1,
        borderBottomColor: theme.dark ? '#333' : '#ddd',
        paddingBottom: 5,
    },
    existingRemarkText: {
        fontSize: 12,
        color: theme.dark ? '#bbb' : '#444',
        marginBottom: 4,
    },
    buttonRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        width: '100%',
        marginTop: 15
    },
    paperButton: {
        flex: 1,
        marginHorizontal: 5,
        borderRadius: 8,
        paddingVertical: 5,

    }
});

export default TasksScreen;
