import React, { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import { STATUS, normalizeStatus, statusLabel } from '../../utils/statusUtils';
import {
  View,
  Text,
  FlatList,
  Pressable, // Restored
  StyleSheet, // Restored
  Dimensions,
  TextInput, // Restored
  Modal, // Restored
  Alert, // Restored
  ActivityIndicator,
  Image,
  ScrollView,
  RefreshControl,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';

// Enable LayoutAnimation for Android
if (Platform.OS === 'android') {
  if (UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }
}
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'; // Restored
import firestore from '@react-native-firebase/firestore'; // ⭐️ Restored
import auth from '@react-native-firebase/auth'; // ⭐️ Restored
import storage from '@react-native-firebase/storage'; // ⭐️ Restored
import { launchCamera, launchImageLibrary } from 'react-native-image-picker'; // ⭐️ Restored
import { Searchbar, Menu, Divider, Button as PaperButton, ProgressBar } from 'react-native-paper'; // ⭐️ Added ProgressBar
import { ThemeContext } from '../../context/ThemeContext';
import Ionicons from 'react-native-vector-icons/Ionicons';
import DatePicker from 'react-native-date-picker'; // ⭐️ Import DatePicker

// Hook to get screen width and calculate scaling factor
const useScreenWidth = () => {
  const [screenWidth, setScreenWidth] = useState(Dimensions.get('window').width);
  useEffect(() => {
    const onChange = ({ window }) => setScreenWidth(window.width);
    const sub = Dimensions.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);
  return screenWidth;
};

// --- CONSTANTS ---
const WORK_LOCATIONS = [
  { label: 'Home', value: 'wfh', icon: 'home-outline' },
  { label: 'Office', value: 'office', icon: 'business-outline' },
  { label: 'Field', value: 'field', icon: 'navigate-outline' },
];

const MAX_PHOTOS = 10; // Define a max photo limit

const getLatestRemark = (remarks) => {
  if (!remarks || remarks.length === 0) return null;
  const validRemarks = remarks.filter(r => r && r.createdAt);
  if (validRemarks.length === 0) return null;

  const sortedRemarks = validRemarks.sort((a, b) => {
    const timeA = a.createdAt ? (a.createdAt.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt).getTime()) : 0;
    const timeB = b.createdAt ? (b.createdAt.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt).getTime()) : 0;
    return timeB - timeA;
  });
  return sortedRemarks[0].text;
};

const formatDate = (deadline) => {
  if (!deadline) return 'No Deadline Set';
  try {
    const date = deadline.toDate ? deadline.toDate() : new Date(deadline);
    const dateOptions = { month: 'short', day: 'numeric' };
    return date.toLocaleDateString(undefined, dateOptions);
  } catch (e) {
    return 'Invalid Date';
  }
};

// ⭐️ NEW: Reminder formatting function
const formatReminderTime = (reminder) => {
  if (!reminder) return 'Set Reminder';
  try {
    const date = reminder.toDate ? reminder.toDate() : new Date(reminder);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (e) {
    return 'Set Reminder';
  }
};

// ⭐️ NEW: Skeleton Loader Component
const SkeletonTaskItem = () => {
  // Basic pulse animation or static placeholder
  return (
    <View style={{ marginVertical: 8, padding: 16, backgroundColor: '#f0f0f0', borderRadius: 12, height: 180, justifyContent: 'center' }}>
      <View style={{ width: '60%', height: 20, backgroundColor: '#e0e0e0', marginBottom: 10, borderRadius: 4 }} />
      <View style={{ width: '40%', height: 15, backgroundColor: '#e0e0e0', marginBottom: 20, borderRadius: 4 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ width: '30%', height: 15, backgroundColor: '#e0e0e0', borderRadius: 4 }} />
        <View style={{ width: '30%', height: 15, backgroundColor: '#e0e0e0', borderRadius: 4 }} />
      </View>
    </View>
  );
};

// --- MAIN COMPONENT ---
const DashboardScreen = () => {
  const { theme } = useContext(ThemeContext);
  const insets = useSafeAreaInsets();
  const screenWidth = useScreenWidth();
  const scale = screenWidth / 375;

  const listContentStyle = useMemo(() => ({
    flexGrow: 1,
    paddingHorizontal: 16 * scale,
    paddingTop: Math.max(insets.top, 12) + 12 * scale,
    paddingBottom: insets.bottom + 120,
  }), [scale, insets.bottom, insets.top]);

  const [tasks, setTasks] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [updateRemark, setUpdateRemark] = useState('');
  const [updateStatus, setUpdateStatus] = useState('');
  const [updateWorkLocation, setUpdateWorkLocation] = useState('wfh');
  const [fieldImageUris, setFieldImageUris] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  // ⭐️ Loading States
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // ⭐️ Refresh Logic
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      setRefreshing(false);
    }, 1000);
  }, []);

  const currentUserId = auth().currentUser?.uid;

  // ⭐️ NEW Reminder States ⭐️
  const [reminderDate, setReminderDate] = useState(null);
  const [showReminderPicker, setShowReminderPicker] = useState(false);

  // ⭐️ NEW Search & Sort States ⭐️
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('deadline'); // 'deadline', 'created', 'title'
  const [locationFilter, setLocationFilter] = useState('all'); // 'all', 'wfh', 'office', 'field'
  const [sortMenuVisible, setSortMenuVisible] = useState(false);


  useEffect(() => {
    if (!currentUserId) return;

    // Task Listener 
    const taskUnsubscribe = firestore()
      .collection('tasks')
      .where('assignedTo', '==', currentUserId)
      .onSnapshot(snapshot => {
        const data = snapshot.docs.map(doc => {
          const taskData = doc.data();
          return { taskId: doc.id, ...taskData, status: normalizeStatus(taskData.status) };
        });
        setTasks(data);
        setLoading(false); // ⭐️ Stop loading
        setRefreshing(false); // Stop refreshing
      }, error => {
        console.error(error);
        setLoading(false);
        setRefreshing(false);
      });

    return () => taskUnsubscribe();
  }, [currentUserId]);

  const coerceDeadline = (value) => {
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate();
    if (value instanceof Date) return value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const isTaskOverdue = useCallback((task) => {
    const deadline = coerceDeadline(task?.deadline);
    if (!deadline) return false;
    return deadline < new Date() && task.status !== STATUS.COMPLETED;
  }, []);

  const totalTasks = tasks.length;
  const pendingTasks = tasks.filter(t => t.status === STATUS.PENDING).length;
  const inProgressTasks = tasks.filter(t => t.status === STATUS.IN_PROGRESS).length;
  const completedTasks = tasks.filter(t => t.status === STATUS.COMPLETED).length;
  const rejectedTasks = tasks.filter(t => t.status === STATUS.REJECTED).length;
  const overdueTasks = tasks.filter(isTaskOverdue).length;

  const statusCounts = useMemo(() => {
    return {
      all: tasks.length,
      [STATUS.PENDING]: pendingTasks,
      [STATUS.IN_PROGRESS]: inProgressTasks,
      [STATUS.COMPLETED]: completedTasks,
      [STATUS.REJECTED]: rejectedTasks,
      overdue: overdueTasks,
    };
  }, [tasks, pendingTasks, inProgressTasks, completedTasks, rejectedTasks, overdueTasks]);

  const statusFilters = useMemo(() => ([
    { key: 'all', label: 'All', icon: 'apps-outline', count: statusCounts.all },
    { key: STATUS.PENDING, label: statusLabel(STATUS.PENDING), icon: 'pause-circle-outline', count: statusCounts[STATUS.PENDING] },
    { key: STATUS.IN_PROGRESS, label: statusLabel(STATUS.IN_PROGRESS), icon: 'time-outline', count: statusCounts[STATUS.IN_PROGRESS] },
    { key: STATUS.COMPLETED, label: statusLabel(STATUS.COMPLETED), icon: 'checkmark-circle-outline', count: statusCounts[STATUS.COMPLETED] },
    { key: 'overdue', label: 'Overdue', icon: 'alert-circle-outline', count: statusCounts.overdue },
    { key: STATUS.REJECTED, label: statusLabel(STATUS.REJECTED), icon: 'close-circle-outline', count: statusCounts[STATUS.REJECTED] },
  ]), [statusCounts]);

  const filteredTasks = useMemo(() => {
    let result = tasks.filter(task => {
      // 1. Status Filter
      const matchesStatus =
        statusFilter === 'all' ? true :
          statusFilter === 'overdue' ? isTaskOverdue(task) :
            task.status === statusFilter;

      // 2. Search Filter
      const matchesSearch = searchQuery.trim() === '' ||
        (task.title && task.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (task.description && task.description.toLowerCase().includes(searchQuery.toLowerCase()));

      // 3. Location Filter
      const matchesLocation = locationFilter === 'all' || task.workLocation === locationFilter;

      // ⭐️ SEPARATION LOGIC: 
      // When filter is 'all', we manually render sections in ListHeaderComponent.
      // So the MAIN FlatList data should be EMPTY or only contain items not covered by headers to avoid duplication?
      // actually, standard pattern: 
      // If 'all', we render EVERYTHING in Header (custom sections) and pass empty array to FlatList data?
      // OR we exclude them here.
      // Let's go with: If 'all', return FALSE here so FlatList renders 0 items, and we render everything in Header.
      // Wait, that breaks 'refreshControl' pulling on empty list? No, ListHeaderComponent scrolls with it.

      const isSplitView = statusFilter === 'all';
      if (isSplitView) return false; // ⭐️ HIDE from main list, render in Header Sections instead

      return matchesStatus && matchesSearch && matchesLocation;
    });

    // 3. Sort Logic
    return result.sort((a, b) => {
      if (sortBy === 'deadline') {
        const dateA = a.deadline ? (a.deadline.toDate ? a.deadline.toDate() : new Date(a.deadline)) : new Date(8640000000000000); // Far future if null
        const dateB = b.deadline ? (b.deadline.toDate ? b.deadline.toDate() : new Date(b.deadline)) : new Date(8640000000000000);
        return dateA - dateB; // Earliest deadline first
      } else if (sortBy === 'created') {
        const dateA = a.createdAt ? (a.createdAt.toDate ? a.createdAt.toDate() : new Date(a.createdAt)) : new Date(0);
        const dateB = b.createdAt ? (b.createdAt.toDate ? b.createdAt.toDate() : new Date(b.createdAt)) : new Date(0);
        return dateB - dateA; // Newest first
      } else if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      return 0;
    });
  }, [tasks, statusFilter, isTaskOverdue, searchQuery, sortBy]);

  const emptyMessage = useMemo(() => {
    switch (statusFilter) {
      case 'all': return 'No active tasks found.';
      case STATUS.PENDING: return 'No pending tasks to show.';
      case STATUS.IN_PROGRESS: return 'No tasks currently in progress.';
      case STATUS.COMPLETED: return 'No completed tasks yet.';
      case STATUS.REJECTED: return 'No rejected tasks to review.';
      case 'overdue': return 'No overdue tasks. Keep up the momentum!';
      default: return 'No tasks found.';
    }
  }, [statusFilter]);

  const handleOpenUpdate = (task) => {
    setSelectedTask(task);
    setUpdateRemark(getLatestRemark(task.remarks) || '');
    setUpdateStatus(task.status);
    setUpdateWorkLocation(task.workLocation || 'wfh');

    // Load existing reminder 
    const existingReminder = task.reminder?.toDate ? task.reminder.toDate() : null;
    setReminderDate(existingReminder);

    // Load existing image URLs for display
    const initialUris = task.workLocation === 'field' && task.fieldProof && Array.isArray(task.fieldProof)
      ? task.fieldProof.map(proof => proof.url)
      : [];

    setFieldImageUris(initialUris);

    setUpdateModalVisible(true);
  };


  // --- Image Picker Functions ---
  const selectPhoto = () => {
    // ... (Image picker functions remain unchanged) ...
    if (fieldImageUris.length >= MAX_PHOTOS) {
      Alert.alert("Limit Reached", `You can upload a maximum of ${MAX_PHOTOS} photos.`);
      return;
    }

    const options = {
      mediaType: 'photo',
      quality: 0.7,
      saveToPhotos: false,
    };

    Alert.alert(
      "Upload Field Photo",
      "Choose a method to upload your field picture.",
      [
        { text: "Take Photo", onPress: () => launchCamera(options, handleImageResponse) },
        { text: "Choose from Gallery", onPress: () => launchImageLibrary(options, handleImageResponse) },
        { text: "Cancel", style: "cancel" }
      ]
    );
  };

  const handleImageResponse = (response) => {
    if (response.didCancel) {

    } else if (response.errorCode) {
      console.error('ImagePicker Error: ', response.errorMessage);
      Alert.alert("Error", `Failed to get image: ${response.errorMessage} `);
    } else if (response.assets && response.assets.length > 0) {
      const uri = response.assets[0].uri;
      // Append the new URI to the existing array
      setFieldImageUris(prevUris => {
        const newUris = [...prevUris, uri];
        // Ensure we don't exceed the limit
        return newUris.slice(0, MAX_PHOTOS);
      });
    }
  };

  // Function to remove an image from the local selection array
  const removeImage = (uriToRemove) => {
    Alert.alert(
      "Remove Photo",
      "Are you sure you want to remove this photo?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove", style: "destructive", onPress: () => {
            setFieldImageUris(prevUris => prevUris.filter(uri => uri !== uriToRemove));
          }
        },
      ]
    );
  };

  // --- Image Upload to Firebase Storage ---
  const uploadImages = async (uris, taskId, userId) => {
    // ... (Image upload function remains unchanged) ...
    if (!uris || uris.length === 0) return [];

    const storageBucket = storage().app?.options?.storageBucket;
    const bucketReference = storageBucket
      ? storage().app.storage(`gs://${storageBucket}`)
      : storage();

    const uploadPromises = uris.map(async (uri, index) => {
      // Only upload new local files (URIs that don't start with http/s)
      if (uri.startsWith('http')) {
        return null;
      }

      // Path: tasks/{taskId}/field_proof/{userId}_{timestamp}_{index}.jpg
      const timestamp = new Date().getTime();
      const filename = `tasks/${taskId}/field_proof/${userId}_${timestamp}_${index}.jpg`;
      const storageRef = bucketReference.ref(filename);

      await storageRef.putFile(uri);
      const downloadURL = await storageRef.getDownloadURL();

      return {
        url: downloadURL,
        path: filename,
        uploadedAt: new Date(),
      };
    });

    // Wait for all uploads to complete and filter out nulls (for existing URLs)
    const uploadedInfos = await Promise.all(uploadPromises);
    return uploadedInfos.filter(info => info !== null);
  };

  // ⭐️ Submission Handler - MODIFIED ⭐️
  const handleSubmitUpdate = async () => {
    if (!selectedTask || !currentUserId || isUploading) return;

    // 1. Separation and Validation remain the same...

    const localNewUris = fieldImageUris.filter(uri => !uri.startsWith('http'));
    const existingProofs = selectedTask.fieldProof && Array.isArray(selectedTask.fieldProof)
      ? selectedTask.fieldProof.filter(proof => fieldImageUris.includes(proof.url))
      : [];

    if (updateWorkLocation === 'field' && fieldImageUris.length === 0) {
      Alert.alert("Field Photo Required", "Please upload at least one photo to verify your location for 'Field' work status.");
      return;
    }

    setIsUploading(true);
    let uploadedProofs = [];

    try {
      // 2. Image Upload
      if (updateWorkLocation === 'field' && localNewUris.length > 0) {
        uploadedProofs = await uploadImages(localNewUris, selectedTask.taskId, currentUserId);
      }

      const allFieldProofs = [...existingProofs, ...uploadedProofs];


      // 3. Prepare Firestore Payload
      const updatePayload = {
        status: updateStatus,
        workLocation: updateWorkLocation,
        updatedAt: firestore.FieldValue.serverTimestamp(),
      };

      // ⭐️ ADD REMINDER TO PAYLOAD ⭐️
      if (reminderDate) {
        // Convert the local Date object to a Firestore Timestamp
        updatePayload.reminder = firestore.Timestamp.fromDate(reminderDate);
      } else if (selectedTask.reminder) {
        // If the user cleared the reminder but the task previously had one
        updatePayload.reminder = firestore.FieldValue.delete();
      }

      // Update/Clear fieldProof array
      if (updateWorkLocation === 'field') {
        updatePayload.fieldProof = allFieldProofs;
      } else {
        updatePayload.fieldProof = firestore.FieldValue.delete();
      }

      // Remarks
      if (updateRemark.trim() !== '') {
        const newRemarkEntry = {
          text: updateRemark,
          createdAt: new Date(),
          userId: currentUserId
        };
        updatePayload.remarks = firestore.FieldValue.arrayUnion(newRemarkEntry);
      }

      // 4. Commit to Firestore
      await firestore().collection('tasks').doc(selectedTask.taskId).update(updatePayload);

      Alert.alert("Success", `Task updated! ${allFieldProofs.length} proof photo(s) saved.`);

      // Reset states
      setUpdateModalVisible(false);
      setSelectedTask(null);
      setUpdateRemark('');
      setUpdateStatus('');
      setUpdateWorkLocation('wfh');
      setFieldImageUris([]);
      setReminderDate(null); // ⭐️ Reset reminder state ⭐️

    } catch (err) {
      console.error("Error submitting update:", err);
      Alert.alert("Error", err.message || "Failed to submit task update. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };


  // ⭐️ Quick Action Handler ⭐️
  const handleQuickStatusUpdate = async (taskId, newStatus) => {
    try {
      await firestore().collection('tasks').doc(taskId).update({
        status: newStatus,
        updatedAt: firestore.FieldValue.serverTimestamp(),
      });

    } catch (error) {
      console.error("Quick Update Error:", error);
      Alert.alert("Error", "Failed to update task status.");
    }
  };



  // ⭐️ TaskItem Component (Inline for access to helpers, or could be extracted)
  const TaskItem = ({ item, showOriginBadge }) => {
    const [expanded, setExpanded] = useState(false);

    const toggleExpand = () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setExpanded(!expanded);
    };

    const deadline = item.deadline ? (item.deadline.toDate ? item.deadline.toDate() : new Date(item.deadline)) : null;
    const normalizedStatus = normalizeStatus(item.status);
    const isOverdue = normalizedStatus === STATUS.IN_PROGRESS && deadline && deadline < new Date();

    const statusColors = {
      [STATUS.IN_PROGRESS]: isOverdue ? '#e74c3c' : '#f1c40f',
      [STATUS.COMPLETED]: '#2ecc71',
      [STATUS.REJECTED]: '#808080',
    };

    const statusColor = statusColors[normalizedStatus] || '#555555';
    const latestRemark = getLatestRemark(item.remarks);
    const taskLocation = (item.workLocation || 'wfh').toUpperCase();
    const locationIcon = WORK_LOCATIONS.find(loc => loc.value === item.workLocation)?.icon || 'alert-circle-outline';

    // Origin Logic
    const isSelfCreated = item.createdBy === currentUserId;
    const originLabel = isSelfCreated ? 'My Task' : 'Assigned';
    const originIcon = isSelfCreated ? 'person-circle-outline' : 'shield-checkmark-outline';
    const originColor = isSelfCreated ? theme.colors.text : theme.colors.primary;

    const reminderTime = item.reminder;
    const isReminderSet = !!reminderTime;

    return (
      <Pressable onPress={toggleExpand} style={[styles.modernCardWrapper, { marginVertical: 12 * scale }]}>
        <View style={[styles.statusStripe, { backgroundColor: statusColor }]} />
        <View style={[styles.modernTaskCard, { backgroundColor: theme.colors.card, padding: 18 * scale, borderRadius: 16 * scale, elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4 }]}>

          {/* HEADER */}
          <View style={[styles.modernTaskHeader, { flexDirection: 'column', alignItems: 'stretch' }]}>
            {/* Row 1: Badges (Origin Left, Status Right) */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 * scale }}>
              {/* Left: Origin Badge (if shown) or spacer */}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {showOriginBadge && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: isSelfCreated ? theme.colors.background : theme.colors.primary + '10', paddingHorizontal: 8 * scale, paddingVertical: 4 * scale, borderRadius: 6 * scale }}>
                    <Ionicons name={originIcon} size={12 * scale} color={originColor} style={{ marginRight: 4 * scale }} />
                    <Text style={{ fontSize: 10 * scale, fontWeight: '700', color: originColor }}>{originLabel}</Text>
                  </View>
                )}
              </View>

              {/* Right: Status Badge */}
              <View
                style={[styles.modernStatusBadge, { backgroundColor: statusColor + '15', borderColor: statusColor, paddingHorizontal: 12 * scale, paddingVertical: 4 * scale }]}
              >
                <Text style={[styles.modernStatusText, { color: statusColor, fontSize: 11 * scale, fontWeight: '800' }]}>
                  {isOverdue ? 'OVERDUE' : normalizedStatus.toUpperCase()}
                </Text>
              </View>
            </View>

            {/* Row 2: Title */}
            <Text
              style={[styles.modernTaskTitle, { color: theme.colors.text, fontSize: 20 * scale, lineHeight: 26 * scale, fontWeight: 'bold' }]}
              numberOfLines={expanded ? undefined : 2}
            >
              {item.title}
            </Text>
          </View>

          {/* DESCRIPTION */}
          <Text
            style={[styles.modernDescription, { color: theme.colors.textSecondary, fontSize: 15 * scale, marginTop: 8 * scale, lineHeight: 22 * scale, marginBottom: 8 * scale }]}
            numberOfLines={expanded ? undefined : 2}
          >
            {item.description || 'No description provided.'}
          </Text>

          {/* EXPANDED CONTENT */}
          {expanded && (
            <View style={{ marginTop: 8 * scale }}>
              <View style={{ height: 1, backgroundColor: theme.colors.border, marginVertical: 12 * scale }} />

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 * scale }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name={locationIcon} size={16 * scale} color={theme.colors.primary} style={{ marginRight: 8 * scale }} />
                  <Text style={{ color: theme.colors.text, fontSize: 14 * scale }}>{taskLocation}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="calendar-outline" size={16 * scale} color={theme.colors.text} style={{ marginRight: 8 * scale }} />
                  <Text style={{ color: theme.colors.text, fontSize: 14 * scale, fontWeight: isOverdue ? 'bold' : 'normal' }}>Due: {formatDate(item.deadline)}</Text>
                </View>
              </View>

              {isReminderSet && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 * scale }}>
                  <Ionicons name="notifications-outline" size={16 * scale} color={theme.colors.text} style={{ marginRight: 8 * scale }} />
                  <Text style={{ color: theme.colors.text, fontSize: 14 * scale }}>Reminder: {formatReminderTime(reminderTime)}</Text>
                </View>
              )}

              {latestRemark && (
                <View style={{ flexDirection: 'row', marginTop: 4 * scale, backgroundColor: theme.colors.background, padding: 10 * scale, borderRadius: 8 * scale }}>
                  <Ionicons name="chatbox-ellipses-outline" size={16 * scale} color={statusColor} style={{ marginRight: 8 * scale, marginTop: 2 * scale }} />
                  <Text style={{ color: theme.colors.text, fontSize: 14 * scale, flex: 1, lineHeight: 20 * scale }}>
                    {latestRemark}
                  </Text>
                </View>
              )}

              {/* ⭐️ Quick Actions Row ⭐️ */}
              <View style={{ flexDirection: 'row', marginTop: 20 * scale }}>


                {normalizedStatus === STATUS.PENDING ? (
                  <Pressable
                    style={[styles.modernActionButton, { backgroundColor: '#2ecc71', flex: 1, marginRight: 12 * scale, height: 48 * scale, borderRadius: 10 * scale }]}
                    onPress={() => handleQuickStatusUpdate(item.taskId, STATUS.IN_PROGRESS)}
                  >
                    <Ionicons name="play" size={20 * scale} color="#fff" style={{ marginRight: 8 * scale }} />
                    <Text style={[styles.modernActionButtonText, { fontSize: 14 * scale, color: '#fff', fontWeight: 'bold' }]}>Start Task</Text>
                  </Pressable>
                ) : normalizedStatus === STATUS.IN_PROGRESS ? (
                  <Pressable
                    style={[styles.modernActionButton, { backgroundColor: '#3498db', flex: 1, marginRight: 12 * scale, height: 48 * scale, borderRadius: 10 * scale }]}
                    onPress={() => {
                      setSelectedTask(item);
                      setUpdateStatus(STATUS.COMPLETED);
                      setUpdateRemark(getLatestRemark(item.remarks) || '');
                      setUpdateWorkLocation(item.workLocation || 'wfh');
                      setUpdateModalVisible(true);
                    }}
                  >
                    <Ionicons name="checkmark-circle" size={20 * scale} color="#fff" style={{ marginRight: 8 * scale }} />
                    <Text style={[styles.modernActionButtonText, { fontSize: 14 * scale, color: '#fff', fontWeight: 'bold' }]}>Complete</Text>
                  </Pressable>
                ) : null}

                <Pressable
                  style={[styles.modernActionButton, { backgroundColor: theme.colors.card, flex: 1, borderWidth: 1, borderColor: theme.colors.border, height: 48 * scale, borderRadius: 10 * scale }]}
                  onPress={() => handleOpenUpdate(item)}
                >
                  <Text style={[styles.modernActionButtonText, { fontSize: 14 * scale, color: theme.colors.text, fontWeight: '600' }]}>View Details</Text>
                </Pressable>
              </View>
            </View>
          )}

          {!expanded && (
            <View style={{ alignItems: 'center', marginTop: 4 * scale, opacity: 0.5 }}>
              <Ionicons name="chevron-down" size={20 * scale} color={theme.colors.textSecondary} />
            </View>
          )}

        </View>
      </Pressable>
    )
  }

  // Wrapper for renderItem to pass to FlatList
  const renderTaskItem = ({ item, showOriginBadge }) => (
    <TaskItem item={item} showOriginBadge={showOriginBadge} />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
      <FlatList
        data={loading ? [1, 2, 3, 4] : filteredTasks} // ⭐️ Show skeletons if loading
        renderItem={loading ? () => <SkeletonTaskItem /> : renderTaskItem}
        keyExtractor={item => loading ? item.toString() : item.taskId}
        contentContainerStyle={listContentStyle}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.colors.primary]} />
        }
        ListHeaderComponentStyle={{ paddingBottom: 12 * scale }}
        ListHeaderComponent={() => (
          <>
            {/* ⭐️ Search & Sort Section ⭐️ */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 * scale }}>
              <Searchbar
                placeholder="Search tasks..."
                onChangeText={setSearchQuery}
                value={searchQuery}
                style={{ flex: 1, backgroundColor: theme.colors.card, elevation: 2, borderRadius: 10 * scale, marginRight: 8 * scale }}
                inputStyle={{ fontSize: 14 * scale, alignSelf: 'center' }} // Fix alignment
                iconColor={theme.colors.textSecondary}
              />
              <Menu
                visible={sortMenuVisible}
                onDismiss={() => setSortMenuVisible(false)}
                anchor={
                  <Pressable
                    onPress={() => setSortMenuVisible(true)}
                    style={{ backgroundColor: theme.colors.card, padding: 12 * scale, borderRadius: 10 * scale, elevation: 2, justifyContent: 'center', alignItems: 'center' }}
                  >
                    <Ionicons name="filter-outline" size={20 * scale} color={theme.colors.primary} />
                  </Pressable>
                }
              >
                <Menu.Item
                  onPress={() => { setSortBy('deadline'); setSortMenuVisible(false); }}
                  title="Deadline (Earliest)"
                  leadingIcon={sortBy === 'deadline' ? 'check' : undefined}
                />
                <Menu.Item
                  onPress={() => { setSortBy('created'); setSortMenuVisible(false); }}
                  title="Created (Newest)"
                  leadingIcon={sortBy === 'created' ? 'check' : undefined}
                />
                <Menu.Item
                  onPress={() => { setSortBy('title'); setSortMenuVisible(false); }}
                  title="Title (A-Z)"
                  leadingIcon={sortBy === 'title' ? 'check' : undefined}
                />
                <Divider />
                <Menu.Item title="Filter by Location" disabled />
                <Menu.Item
                  onPress={() => { setLocationFilter('all'); setSortMenuVisible(false); }}
                  title="All Locations"
                  leadingIcon={locationFilter === 'all' ? 'check' : undefined}
                />
                <Menu.Item
                  onPress={() => { setLocationFilter('wfh'); setSortMenuVisible(false); }}
                  title="Home (WFH)"
                  leadingIcon={locationFilter === 'wfh' ? 'check' : undefined}
                />
                <Menu.Item
                  onPress={() => { setLocationFilter('office'); setSortMenuVisible(false); }}
                  title="Office"
                  leadingIcon={locationFilter === 'office' ? 'check' : undefined}
                />
                <Menu.Item
                  onPress={() => { setLocationFilter('field'); setSortMenuVisible(false); }}
                  title="Field"
                  leadingIcon={locationFilter === 'field' ? 'check' : undefined}
                />
              </Menu>
            </View>

            {/* Summary Cards (Moved UP) */}
            <View style={[styles.summaryContainer, { marginTop: 0 }]}>
              <View style={[styles.summaryCard, { backgroundColor: '#3498db', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="list-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>Total: {totalTasks}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: '#6366f1', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="pause-circle-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>Pending: {pendingTasks}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: '#f1c40f', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="time-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>In Progress: {inProgressTasks}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: '#2ecc71', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="checkmark-done-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>Completed: {completedTasks}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: '#e74c3c', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="close-circle-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>Rejected: {rejectedTasks}</Text>
              </View>
              <View style={[styles.summaryCard, { backgroundColor: '#ff7f50', padding: 12 * scale, borderRadius: 12 * scale }]}>
                <Ionicons name="alert-circle-outline" size={24 * scale} color="#fff" />
                <Text style={[styles.summaryText, { fontSize: 14 * scale }]}>Overdue: {overdueTasks}</Text>
              </View>
            </View>

            {/* Filter Tabs (Moved UP) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.filterRow, { marginBottom: 12 * scale }]}
            >
              {statusFilters.map(filter => {
                const isActive = statusFilter === filter.key;
                const chipTextColor = isActive ? '#fff' : theme.colors.text;
                return (
                  <Pressable
                    key={filter.key}
                    onPress={() => setStatusFilter(filter.key)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: isActive ? theme.colors.primary : theme.colors.card,
                        borderColor: isActive ? theme.colors.primary : theme.colors.border,
                        shadowColor: theme.dark ? '#000' : theme.colors.primary,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                  >
                    <Ionicons name={filter.icon} size={16 * scale} color={chipTextColor} style={{ marginRight: 6 }} />
                    <View style={styles.filterChipLabel}>
                      <Text style={[styles.filterChipText, { color: chipTextColor }]} numberOfLines={1}>
                        {filter.label}
                      </Text>
                      <Text style={[styles.filterChipCount, { color: chipTextColor }]}>{filter.count}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* ⭐️ Daily Progress Bar ⭐️ */}
            <View style={{ marginBottom: 16 * scale, backgroundColor: theme.colors.card, padding: 16 * scale, borderRadius: 12 * scale, elevation: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 * scale }}>
                <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 14 * scale }}>Daily Progress</Text>
                <Text style={{ color: theme.colors.primary, fontWeight: '700', fontSize: 14 * scale }}>
                  {totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0}%
                </Text>
              </View>
              <ProgressBar
                progress={totalTasks > 0 ? completedTasks / totalTasks : 0}
                color={theme.colors.primary}
                style={{ height: 8 * scale, borderRadius: 4 * scale, backgroundColor: theme.colors.border }}
              />
              <Text style={{ color: theme.colors.textSecondary, fontSize: 12 * scale, marginTop: 8 * scale }}>
                {completedTasks} of {totalTasks} tasks completed
              </Text>
            </View>

            {/* ⭐️ Working On (In Progress) Section (Moved DOWN) ⭐️ */}
            {statusFilter === 'all' && tasks.filter(t => t.status === STATUS.IN_PROGRESS).length > 0 && (
              <View style={{ marginBottom: 16 * scale }}>
                <Text style={{ fontSize: 16 * scale, fontWeight: '700', color: theme.colors.text, marginBottom: 8 * scale, marginLeft: 4 * scale }}>
                  🔥 Working On Now
                </Text>
                {tasks.filter(t => t.status === STATUS.IN_PROGRESS).map(task => (
                  <View key={task.taskId}>
                    {renderTaskItem({ item: task })}
                  </View>
                ))}
              </View>
            )}

            {/* ⭐️ SEPARATION: Admin Assigned vs Personal Tasks ⭐️ */}
            {statusFilter === 'all' && (
              <>
                {/* 1. Admin Assigned (Created by someone else or system) */}
                {tasks.filter(t => t.status !== STATUS.IN_PROGRESS && t.createdBy !== currentUserId).length > 0 && (
                  <View style={{ marginBottom: 16 * scale }}>
                    <Divider style={{ marginTop: 8 * scale, marginBottom: 16 * scale }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 * scale, marginLeft: 4 * scale }}>
                      <Ionicons name="shield-checkmark-outline" size={18 * scale} color={theme.colors.primary} style={{ marginRight: 6 * scale }} />
                      <Text style={{ fontSize: 16 * scale, fontWeight: '700', color: theme.colors.text }}>
                        Assigned by Admin
                      </Text>
                    </View>
                    {tasks.filter(t => t.status !== STATUS.IN_PROGRESS && t.createdBy !== currentUserId).map(task => (
                      <View key={task.taskId}>
                        {renderTaskItem({ item: task, showOriginBadge: true })}
                      </View>
                    ))}
                  </View>
                )}

                {/* 2. Personal Tasks (Created by self) */}
                {tasks.filter(t => t.status !== STATUS.IN_PROGRESS && t.createdBy === currentUserId).length > 0 && (
                  <View style={{ marginBottom: 16 * scale }}>
                    {tasks.some(t => t.status !== STATUS.IN_PROGRESS && t.createdBy !== currentUserId) && <Divider style={{ marginTop: 8 * scale, marginBottom: 16 * scale }} />}
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 * scale, marginLeft: 4 * scale }}>
                      <Ionicons name="person-outline" size={18 * scale} color={theme.colors.text} style={{ marginRight: 6 * scale }} />
                      <Text style={{ fontSize: 16 * scale, fontWeight: '700', color: theme.colors.text }}>
                        My Personal Tasks
                      </Text>
                    </View>
                    {tasks.filter(t => t.status !== STATUS.IN_PROGRESS && t.createdBy === currentUserId).map(task => (
                      <View key={task.taskId}>
                        {renderTaskItem({ item: task, showOriginBadge: true })}
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}


            {/* If NOT filtering by ALL (e.g. filtered by Pending), just show standard list header spacer */}
            {statusFilter !== 'all' && <View style={{ height: 12 * scale }} />}

          </>
        )}
        ListEmptyComponent={() => (
          <View style={styles.emptyContainer}>
            <Ionicons name="document-text-outline" size={50 * scale} color="#ccc" />
            <Text style={[styles.emptyText, { color: theme.colors.text, fontSize: 16 * scale }]}>{emptyMessage}</Text>
          </View>
        )}
      />

      {/* --- TASK Update Modal --- */}
      <Modal visible={updateModalVisible} transparent animationType="slide" onRequestClose={() => setUpdateModalVisible(false)} >
        <View style={styles.modalBackground}>
          <View style={[styles.modalContainer, { backgroundColor: theme.colors.card, padding: 20 * scale, borderRadius: 12 * scale }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text, fontSize: 18 * scale, marginBottom: 12 * scale }]}>
              Update Task: {selectedTask?.title}
            </Text>

            {/* ⭐️ REMINDER SECTION ⭐️ */}
            <Text style={{ color: theme.colors.text, marginTop: 12 * scale, fontSize: 14 * scale, fontWeight: '600' }}>
              Set Task Reminder:
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 * scale }}>
              <Pressable
                style={[
                  styles.modalButton,
                  {
                    backgroundColor: reminderDate ? theme.colors.primary : theme.colors.border,
                    flex: 3,
                    marginRight: 8 * scale,
                  }
                ]}
                onPress={() => setShowReminderPicker(true)}
              >
                <Text style={[styles.modalButtonText, { fontSize: 13 * scale }]}>
                  {reminderDate ? formatReminderTime(reminderDate) : 'Tap to Set Date & Time'}
                </Text>
              </Pressable>
              {reminderDate && (
                <Pressable
                  style={[styles.modalButton, { backgroundColor: '#e74c3c', flex: 1, }]}
                  onPress={() => setReminderDate(null)} // Clear the reminder
                >
                  <Ionicons name="trash-outline" size={18 * scale} color="#fff" />
                </Pressable>
              )}
            </View>
            {/* END REMINDER SECTION */}


            {/* Work Location Update */}
            <Text style={{ color: theme.colors.text, marginTop: 12 * scale, fontSize: 14 * scale, fontWeight: '600' }}>
              Working From:
            </Text>
            <View style={{ flexDirection: 'row', marginTop: 8 * scale, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              {WORK_LOCATIONS.map(location => (
                <Pressable
                  key={location.value}
                  onPress={() => { setUpdateWorkLocation(location.value); if (location.value !== 'field') setFieldImageUris([]); }}
                  style={{
                    backgroundColor: updateWorkLocation === location.value ? theme.colors.primary + '20' : theme.colors.card,
                    borderColor: updateWorkLocation === location.value ? theme.colors.primary : theme.colors.border,
                    borderWidth: 1.5,
                    paddingVertical: 10 * scale,
                    paddingHorizontal: 8 * scale,
                    borderRadius: 8 * scale,
                    width: '32%',
                    alignItems: 'center',
                    marginBottom: 8 * scale,
                  }}
                >
                  <Ionicons
                    name={location.icon}
                    size={20 * scale}
                    color={updateWorkLocation === location.value ? theme.colors.primary : theme.colors.text}
                  />
                  <Text style={{
                    color: updateWorkLocation === location.value ? theme.colors.primary : theme.colors.text,
                    fontSize: 10 * scale,
                    fontWeight: '600',
                    marginTop: 4 * scale
                  }}>
                    {location.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* FIELD PHOTO UPLOAD SECTION */}
            {updateWorkLocation === 'field' && (
              <View style={{ marginTop: 15 * scale, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8 * scale, padding: 10 * scale }}>
                <Text style={{ color: theme.colors.primary, fontSize: 14 * scale, fontWeight: '700', marginBottom: 8 * scale }}>
                  Field Work Proof ({fieldImageUris.length}/{MAX_PHOTOS} photos)
                </Text>

                <Pressable
                  style={[styles.photoButton, { backgroundColor: theme.colors.primary, padding: 10 * scale, borderRadius: 8 * scale }]}
                  onPress={selectPhoto}
                  disabled={isUploading || fieldImageUris.length >= MAX_PHOTOS}
                >
                  <Ionicons name={"camera-outline"} size={20 * scale} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 14 * scale, fontWeight: '600', marginLeft: 10 * scale }}>
                    {fieldImageUris.length >= MAX_PHOTOS ? `Max Photos (${MAX_PHOTOS}) Reached` : 'Add Photo (Camera/Gallery)'}
                  </Text>
                </Pressable>

                {/* Image Gallery ScrollView */}
                {fieldImageUris.length > 0 && (
                  <ScrollView horizontal style={{ marginTop: 8 * scale, height: 80 * scale }} contentContainerStyle={{ alignItems: 'center' }}>
                    {fieldImageUris.map((uri, index) => (
                      <View key={index} style={{ marginRight: 10 * scale }}>
                        <Image source={{ uri: uri }} style={{ width: 60 * scale, height: 60 * scale, borderRadius: 6 * scale }} />
                        <Pressable
                          style={styles.removeButton}
                          onPress={() => removeImage(uri)}
                        >
                          <Ionicons name="close-circle" size={18 * scale} color="#e74c3c" />
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            )}


            {/* Task Status Update */}
            <Text style={{ color: theme.colors.text, marginTop: 12 * scale, fontSize: 14 * scale, fontWeight: '600' }}>
              Select New Status:
            </Text>
            <View style={{ flexDirection: 'row', marginTop: 8 * scale, flexWrap: 'wrap' }}>
              {[STATUS.IN_PROGRESS, STATUS.COMPLETED, STATUS.REJECTED].map(status => (
                <Pressable
                  key={status}
                  onPress={() => setUpdateStatus(status)}
                  style={{
                    backgroundColor: updateStatus === status ? '#3498db' : theme.colors.card,
                    borderColor: updateStatus === status ? '#3498db' : theme.colors.border,
                    borderWidth: 1,
                    paddingVertical: 8 * scale,
                    paddingHorizontal: 12 * scale,
                    borderRadius: 8 * scale,
                    marginRight: 8 * scale,
                    marginBottom: 8 * scale,
                  }}
                >
                  <Text style={{ color: updateStatus === status ? '#fff' : theme.colors.text, fontSize: 12 * scale, fontWeight: '600' }}>
                    {statusLabel(status)}
                  </Text>
                </Pressable>
              ))}
            </View>


            {/* Remark Update */}
            <TextInput
              placeholder="Add/Update Remark (optional)..."
              placeholderTextColor="#888"
              style={[styles.input, {
                color: theme.colors.text,
                fontSize: 14 * scale,
                borderColor: theme.colors.border,
                padding: 12 * scale,
                borderRadius: 8 * scale,
                marginTop: 12 * scale
              }]}
              value={updateRemark}
              onChangeText={setUpdateRemark}
              multiline
              numberOfLines={3}
            />

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 * scale }}>
              <Pressable style={[styles.modalButton, { backgroundColor: '#bdc3c7', flex: 1, marginRight: 6 * scale }]} onPress={() => setUpdateModalVisible(false)} disabled={isUploading}>
                <Text style={[styles.modalButtonText, { fontSize: 14 * scale }]}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalButton, { backgroundColor: theme.colors.primary, flex: 1, marginLeft: 6 * scale }]} onPress={handleSubmitUpdate} disabled={isUploading}>
                {isUploading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={[styles.modalButtonText, { fontSize: 14 * scale }]}>Submit Update</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ⭐️ DatePicker Component for Reminder ⭐️ */}
      <DatePicker
        modal
        open={showReminderPicker}
        date={reminderDate || new Date()} // Use existing date or current date
        onConfirm={(date) => {
          setShowReminderPicker(false);
          setReminderDate(date); // Save the selected Date object
        }}
        onCancel={() => {
          setShowReminderPicker(false);
        }}
        minimumDate={new Date()}
        mode="datetime"
        title={`Set Reminder for "${selectedTask?.title || 'Task'}"`}
        textColor={theme.colors.text}
      />

    </SafeAreaView>
  );
};

// --- STYLESHEET (Only one new style for reminder display in the modal) ---
const styles = StyleSheet.create({
  // ... existing styles remain the same ...
  summaryContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  summaryCard: {
    flexBasis: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  summaryText: {
    color: '#fff',
    fontWeight: '700',
    marginLeft: 8,
  },
  modernCardWrapper: {
    flexDirection: 'row',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    backgroundColor: 'transparent',
  },
  statusStripe: {
    width: 6,
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
  },
  modernTaskCard: {
    flex: 1,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    overflow: 'hidden',
  },
  modernTaskHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  modernTaskTitle: {
    fontWeight: '800',
    flex: 1,
    marginRight: 10,
  },
  modernStatusBadge: {
    borderRadius: 20,
    borderWidth: 1,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  modernStatusText: {
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  modernDescription: {
    fontWeight: '400',
  },
  modernInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  modernInfoText: {
    fontWeight: '500',
  },
  modernActionButton: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  modernActionButtonText: {
    color: '#fff',
    fontWeight: '600',
    marginLeft: 6,
  },
  filterRow: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    marginRight: 10,
    elevation: 3,
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    minWidth: 110,
  },
  filterChipLabel: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  filterChipText: {
    fontFamily: 'Poppins',
    fontWeight: '600',
    letterSpacing: 0.2,
    fontSize: 12,
  },
  filterChipCount: {
    fontFamily: 'Poppins',
    fontWeight: '600',
    fontSize: 11,
  },

  modalBackground: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center' },
  modalContainer: { width: '85%' },
  modalTitle: { fontWeight: 'bold', marginBottom: 12 },
  input: { borderWidth: 1 },
  modalButton: { paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  modalButtonText: { color: '#fff', fontWeight: 'bold' },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeButton: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#fff',
    borderRadius: 10,
  },

  emptyContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: 50 },
  emptyText: { marginTop: 16, textAlign: 'center' },
});

export default DashboardScreen;

