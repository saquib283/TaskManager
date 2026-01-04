import React from 'react';
import { View, Text, Pressable, Dimensions } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';

const AdminCard = ({
  item,
  theme,
  scale,
  users,
  adminStats,
  styles,
  onPressViewTasks,
  onPressChangeRole,
  onPressAssignUser,
  onPressAssignTask,
  onCardPress,
  locationLabel,
  coordinates,
}) => {
  const screenWidth = Dimensions.get('window').width;
  const stats = adminStats[item.id] || { totalTasks: 0, inprogressTasks: 0 };
  const assignedUsersCount = users.filter(user => user.adminId === item.id).length;
  const totalTasks = stats.totalTasks || 0;
  const iconSize = 14 * scale;
  const verticalAdjustment = 1;

  const emailLabel = item.email || 'Email not provided';
  const phoneLabel = item.phone || 'Phone not provided';
  const hasEmail = Boolean(item.email);
  const hasPhone = Boolean(item.phone);

  const latitude = coordinates?.latitude ?? null;
  const longitude = coordinates?.longitude ?? null;
  const formattedCoordinates =
    latitude != null && longitude != null
      ? `(${latitude.toFixed(3)}, ${longitude.toFixed(3)})`
      : null;
  const locationDisplay = locationLabel || formattedCoordinates || null;

  return (
    <View style={{ marginBottom: 16 }}>
      <Pressable
        onPress={() => onCardPress(item.id)}
        style={[styles.adminCard, { backgroundColor: theme.colors.card, padding: 16 * scale, borderRadius: 12 * scale, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.adminName, { color: theme.colors.text, fontSize: 16 * scale }]} numberOfLines={1}>
            {item.name || 'Unknown User'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={() => onPressViewTasks(item)} style={[styles.viewTasksButton, { backgroundColor: theme.colors.primary + '22', borderColor: theme.colors.primary }]}>
              <Ionicons name="eye-outline" size={14 * scale} color={theme.colors.primary} />
              <Text style={[styles.viewTasksText, { color: theme.colors.primary }]}>View Tasks</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.emailRow}>
          <Ionicons name={hasEmail ? 'mail-outline' : 'close-circle-outline'} size={iconSize} color={theme.colors.text} style={{ marginRight: 5, marginTop: verticalAdjustment }} />
          <Text style={[styles.adminEmailText, { color: theme.colors.text, fontSize: iconSize, opacity: 0.7 }]} numberOfLines={1}>
            {emailLabel}
          </Text>
        </View>
        <View style={[styles.emailRow, { marginTop: 4 }]}>
          <Ionicons name={hasPhone ? 'call-outline' : 'close-circle-outline'} size={iconSize} color={theme.colors.text} style={{ marginRight: 5, marginTop: verticalAdjustment }} />
          <Text style={[styles.adminEmailText, { color: theme.colors.text, fontSize: iconSize, opacity: 0.7 }]} numberOfLines={1}>
            {hasPhone ? phoneLabel : 'Phone not provided'}
          </Text>
        </View>
        {locationDisplay ? (
          <View style={[styles.emailRow, { alignItems: 'flex-start', marginBottom: 8 }]}>
            <Ionicons name="location-outline" size={iconSize} color={theme.colors.text} style={{ marginRight: 5, marginTop: 2 }} />
            <Text
              style={[styles.adminEmailText, { color: theme.colors.text, fontSize: iconSize, opacity: 0.7, flex: 1 }]}
            >
              {locationDisplay}
            </Text>
          </View>
        ) : null}

        <View style={[styles.infoRow, { borderTopColor: theme.colors.border }]}>
          <View style={[styles.infoPill, { backgroundColor: theme.dark ? theme.colors.card : theme.colors.background }]}>
            <Ionicons name="people-outline" size={iconSize} color={theme.colors.success} style={{ marginTop: verticalAdjustment }} />
            <Text style={[styles.infoText, { color: theme.colors.text, fontSize: 13 * scale }]}>{assignedUsersCount} Users Assigned</Text>
          </View>
          <View style={[styles.infoPill, { backgroundColor: theme.dark ? theme.colors.card : theme.colors.background }]}>
            <Ionicons name="list-outline" size={iconSize} color={theme.colors.warning} style={{ marginTop: verticalAdjustment }} />
            <Text style={[styles.infoText, { color: theme.colors.text, fontSize: 13 * scale }]}>{totalTasks} Total Tasks</Text>
          </View>
        </View>
      </Pressable>

      <View style={[styles.actionRow, { backgroundColor: theme.colors.card }]}>
        <Pressable onPress={() => onPressChangeRole(item)} style={({ pressed }) => [styles.actionButton, { backgroundColor: pressed ? theme.colors.danger + '33' : theme.colors.background, borderColor: theme.colors.danger, width: (screenWidth / 3) - 20, opacity: pressed ? 0.8 : 1 }]}>
          <Ionicons name="swap-horizontal-outline" size={14 * scale} color={theme.colors.danger} style={{ marginRight: 4 }} />
          <Text style={[styles.actionButtonText, { color: theme.colors.danger, fontSize: 11 * scale }]}>Role</Text>
        </Pressable>
        <Pressable onPress={() => onPressAssignUser(item)} style={({ pressed }) => [styles.actionButton, { backgroundColor: pressed ? theme.colors.info + '33' : theme.colors.background, borderColor: theme.colors.info, width: (screenWidth / 3) - 20, opacity: pressed ? 0.8 : 1 }]}>
          <Ionicons name="person-add-outline" size={14 * scale} color={theme.colors.info} style={{ marginRight: 4 }} />
          <Text style={[styles.actionButtonText, { color: theme.colors.info, fontSize: 11 * scale }]}>ADD User</Text>
        </Pressable>
        <Pressable onPress={() => onPressAssignTask(item)} style={({ pressed }) => [styles.actionButton, { backgroundColor: pressed ? theme.colors.success + '33' : theme.colors.background, borderColor: theme.colors.success, width: (screenWidth / 3) - 20, opacity: pressed ? 0.8 : 1 }]}>
          <Ionicons name="briefcase-outline" size={14 * scale} color={theme.colors.success} style={{ marginRight: 4 }} />
          <Text style={[styles.actionButtonText, { color: theme.colors.success, fontSize: 11 * scale }]}>ADD Task</Text>
        </Pressable>
      </View>
    </View>
  );
};

export default AdminCard;


