import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import { Alert, Platform } from 'react-native';

/**
 * 100% Robust Strategy:
 * 1. Write file to App's Temporary Cache (Always allowed, no permissions needed).
 * 2. Share that temporary file.
 * 3. User chooses 'Save to Downloads' or 'Drive' or 'PDF Viewer' from the Sheet.
 * 
 * This avoids all Android Scoped Storage / FileProvider permission crashes.
 *
 * @param {string} fileName - e.g. 'report.pdf'
 * @param {string} base64Data - base64 string
 */
export const saveAndOpenReport = async (fileName, base64Data) => {
    try {
        // 1. Clean Path: Use CachesDirectory (Android/iOS safe, no permissions)
        const cacheFilePath = `${RNFS.CachesDirectoryPath}/${fileName}`;

        // 2. Write File
        try {
            await RNFS.writeFile(cacheFilePath, base64Data, 'base64');
        } catch (writeError) {
            console.error('[ReportHelper] Cache Write Error:', writeError);
            throw new Error('Failed to prepare report file.');
        }

        // 3. Share Options
        const shareOptions = {
            title: 'Report Ready',
            message: 'Here is your report.',
            url: `file://${cacheFilePath}`, // Cache paths are usually sharable directly
            type: 'application/pdf',
            failOnCancel: false,
            showAppsToView: true,
            filename: fileName,
            subject: fileName
        };

        // 4. Attempt Share
        await new Promise(resolve => setTimeout(resolve, 150)); // UI Settlement

        try {
            await Share.open(shareOptions);
            return { path: cacheFilePath, success: true };
        } catch (shareErr) {
            // If File URI fails (rare in cache, but possible without FileProvider on some OS versions),
            // fallback to Data URI.


            if (shareErr?.message?.includes('User did not share')) {
                return { path: cacheFilePath, success: true };
            }

            try {
                await Share.open({
                    ...shareOptions,
                    url: `data:application/pdf;base64,${base64Data}`
                });
                return { path: null, success: true };
            } catch (dataErr) {
                if (dataErr?.message?.includes('User did not share')) {
                    return { path: null, success: true };
                }
                // 5. Fallback: Android Native Intent (works well for viewing, even if Share fails)
                if (Platform.OS === 'android') {
                    try {
                        console.log('Attempting Native Android Intent...');
                        await ReactNativeBlobUtil.android.actionViewIntent(
                            cacheFilePath,
                            'application/pdf'
                        );
                        return { path: cacheFilePath, success: true };
                    } catch (intentErr) {
                        console.log('Native Intent failed.', intentErr);
                    }
                }

                throw new Error('All share/view methods failed.');
            }
        }

    } catch (error) {
        console.error('[ReportHelper] Final Error:', error);
        Alert.alert('Share Error', `Note: Report generated but could not open.\nFile at: ${fileName}`);
        // Return false instead of throwing, so Dashboard can handle gracefully
        return { path: null, success: false };
    }
};
