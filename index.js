// /**
//  * @format
//  */

// import { AppRegistry } from 'react-native';
// import App from './App';
// import { name as appName } from './app.json';

// AppRegistry.registerComponent("TaskManagerApp", () => App);



/**
 * @format
 */

import { AppRegistry, Platform, TextInput } from 'react-native';

if (TextInput.defaultProps == null) {
    TextInput.defaultProps = {};
}
TextInput.defaultProps.autoCorrect = false;
TextInput.defaultProps.spellCheck = false;
import App from './App';
import { name as appName } from './app.json';
import messaging from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';




messaging().setBackgroundMessageHandler(async remoteMessage => {
    console.log('Background notification received:', remoteMessage);
    if (Platform.OS === 'android') {
        try {
            await notifee.createChannel({ id: 'default', name: 'Default Channel' });
        } catch { }
    }
    await notifee.displayNotification({
        title: remoteMessage.notification?.title || remoteMessage.data?.title,
        body: remoteMessage.notification?.body || remoteMessage.data?.body,
        android: {
            channelId: 'default',
            smallIcon: 'ic_launcher',
        },

    });
});
AppRegistry.registerComponent(appName, () => App);
