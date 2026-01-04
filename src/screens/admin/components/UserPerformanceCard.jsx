import React from 'react';
import { TouchableOpacity, View, Image } from 'react-native';
import { Text } from 'react-native-paper';
import Ionicons from 'react-native-vector-icons/Ionicons';

const UserPerformanceCard = ({ user, theme, scale, onPress, styles }) => {
  const { name, profilePicUrl } = user;
  return (
    <TouchableOpacity
      style={[styles.userCardNew, { backgroundColor: theme.colors.card }]}
      onPress={() => onPress(user)}
    >
      <View style={styles.userCardContent}>
        <View style={styles.nameContainer}>
          {profilePicUrl ? (
            <Image source={{ uri: profilePicUrl }} style={styles.profileImage} />
          ) : (
            <Ionicons name="person-circle-outline" size={28 * scale} color={theme.colors.primary} />
          )}
          <Text style={[styles.userNameText, { color: theme.colors.text, fontSize: 18 * scale }]}>
            {name}
          </Text>
        </View>
        <Ionicons
          name="chevron-forward-outline"
          size={22 * scale}
          color={theme.colors.border}
          style={styles.actionChevron}
        />
      </View>
    </TouchableOpacity>
  );
};

export default UserPerformanceCard;

