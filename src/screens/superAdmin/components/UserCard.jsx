import React from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';

const UserCard = ({
  item,
  theme,
  screenWidth,
  admins,
  setUsers,
  setTaskModalData,
  openAdminOptionsModal,
  openChangeAdminModal,
  setSelectedUserForAdminAction,
  setIsLoading,
  openViewTasksModal,
  styles,
  locationLabel,
  coordinates,
}) => {
  const scale = screenWidth / 375;
  const iconSize = 14 * scale;
  const assignedAdmin = admins.find(admin => admin.uid === item.adminId);
  const assignedAdminName = assignedAdmin ? assignedAdmin.name : 'No Admin';
  const isAssigned = !!item.adminId;
  const adminContactIcon = assignedAdmin?.email ? 'mail-outline' : assignedAdmin?.phone ? 'call-outline' : 'alert-circle-outline';
  const adminContactText = assignedAdmin?.email || assignedAdmin?.phone || 'No contact info';
  const adminContactColor = assignedAdmin?.email || assignedAdmin?.phone ? theme.colors.primary : theme.colors.text;
  const latitude = coordinates?.latitude ?? null;
  const longitude = coordinates?.longitude ?? null;
  const hasCoordinateData = latitude != null && longitude != null;
  const formattedCoordinates =
    latitude != null && longitude != null
      ? `(${latitude.toFixed(3)}, ${longitude.toFixed(3)})`
      : null;
  const locationDisplay = locationLabel
    || formattedCoordinates
    || 'Location not provided';
  const handleAssignTask = () => setTaskModalData({ isVisible: true, user: item });
  const handleAdminAction = (userItem) => {
    setSelectedUserForAdminAction(userItem);
    if (isAssigned) openAdminOptionsModal(); else openChangeAdminModal();
  };

  return (
    <View style={{ marginBottom: 16 }}>
      <Pressable
        onPress={() => openViewTasksModal(item)}
        style={[styles.userCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border, padding: 16 * scale, borderRadius: 12 * scale, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.userName, { color: theme.colors.text, fontSize: 16 * scale }]}>
            {item.name || 'Unknown User'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={() => openViewTasksModal(item)} style={[styles.viewTasksButton, { backgroundColor: theme.colors.background + '22', borderColor: theme.colors.border }]}>
              <Ionicons name="eye-outline" size={14 * scale} color={theme.colors.border} />
              <Text style={[styles.viewTasksText, { color: theme.colors.text }]}>View Tasks</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.emailRow}>
          <Ionicons name="mail-outline" size={iconSize} color={theme.colors.text} style={{ marginRight: 5 }} />
          <Text style={[styles.userContactText, { color: theme.colors.text, fontSize: iconSize, opacity: 0.7 }]}>
            {item.email || 'No email provided'}
          </Text>
        </View>
        <View style={styles.emailRow}>
          <Ionicons name="call-outline" size={iconSize} color={theme.colors.text} style={{ marginRight: 5 }} />
          <Text style={[styles.userContactText, { color: theme.colors.text, fontSize: iconSize, opacity: 0.7 }]}>
            {item.phone || 'No phone number'}
          </Text>
        </View>
        <View style={[styles.emailRow, { marginBottom: 6, alignItems: 'flex-start' }]}>
          <Ionicons name="location-outline" size={iconSize} color={theme.colors.text} style={{ marginRight: 5, marginTop: 2 }} />
          <Text
            style={[
              styles.userContactText,
              {
                color: theme.colors.text,
                fontSize: iconSize,
                opacity: 0.7,
                flex: 1,
                flexWrap: 'wrap',
              },
            ]}
          >
            {locationDisplay}
          </Text>
        </View>

        <View style={[styles.infoRow, { borderTopColor: theme.dark ? '#333' : '#eee' }]}>
          <View style={[styles.infoPill, { backgroundColor: theme.dark ? theme.colors.card : theme.colors.background }]}>
            <Ionicons name="shield-checkmark-outline" size={iconSize} color={adminContactColor} />
            <Text style={[styles.infoText, { color: theme.colors.text, fontSize: 13 * scale }]}>
              {assignedAdminName}
            </Text>
          </View>
          <View style={[styles.infoPill, { backgroundColor: theme.dark ? theme.colors.card : theme.colors.background }]}>
            <Ionicons name={adminContactIcon} size={iconSize} color={adminContactColor} />
            <Text style={[styles.infoText, { color: theme.colors.text, fontSize: 13 * scale }]}>
              {adminContactText}
            </Text>
          </View>
        </View>
      </Pressable>

      <View style={[styles.actionRow, { backgroundColor: theme.colors.card }]}>
        <Pressable onPress={() => handleAdminAction(item)} style={({ pressed }) => [styles.actionButton, { backgroundColor: pressed ? theme.colors.primary + '22' : theme.colors.card, borderColor: theme.colors.primary, width: (screenWidth / 3) - 32, marginHorizontal: 8, opacity: pressed ? 0.8 : 1 }]}>
          <Ionicons name={isAssigned ? 'people-outline' : 'person-add-outline'} size={12 * scale} color={theme.colors.primary} style={{ marginRight: 2 }} />
          <Text numberOfLines={1} style={[styles.actionButtonText, { color: theme.colors.primary, fontSize: 10 * scale }]}>
            {isAssigned ? 'Options' : 'Assign'}
          </Text>
        </Pressable>
        <Pressable onPress={handleAssignTask} style={({ pressed }) => [styles.actionButton, { backgroundColor: pressed ? theme.colors.border + '22' : theme.colors.card, borderColor: theme.colors.border, width: (screenWidth / 3) - 32, marginHorizontal: 8, opacity: pressed ? 0.8 : 1 }]}>
          <Ionicons name="briefcase-outline" size={12 * scale} color={theme.colors.border} style={{ marginRight: 2 }} />
          <Text numberOfLines={1} style={[styles.actionButtonText, { color: theme.colors.text, fontSize: 10 * scale }]}>Assign Task</Text>
        </Pressable>
        <Pressable
          onPress={handleAssignTask}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: pressed ? theme.colors.notification + '22' : theme.colors.card,
              borderColor: theme.colors.notification,
              width: (screenWidth / 3) - 32,
              marginHorizontal: 8,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={12 * scale} color={theme.colors.notification} style={{ marginRight: 2 }} />
          <Text numberOfLines={1} style={[styles.actionButtonText, { color: theme.colors.notification, fontSize: 10 * scale }]}>Quick</Text>
        </Pressable>
      </View>
    </View>
  );
};

export default UserCard;
