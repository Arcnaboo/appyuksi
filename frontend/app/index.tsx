import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  StyleSheet, 
  SafeAreaView, 
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  Linking
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface User {
  id: string;
  name: string;
  phone: string;
}

interface Job {
  id: string;
  name: string;
  description: string;
  pickup_address: string;
  pickup_lat?: number;
  pickup_lng?: number;
  delivery_address: string;
  delivery_lat?: number;
  delivery_lng?: number;
  customer_phone: string;
  status: string;
  created_at: string;
}

export default function YuksiTempApp() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [myJobs, setMyJobs] = useState<Job[]>([]);
  const [activeTab, setActiveTab] = useState<'available' | 'my-jobs'>('available');
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [locationPermission, setLocationPermission] = useState<Location.LocationPermissionResponse | null>(null);

  useEffect(() => {
    checkAuthStatus();
    requestLocationPermission();
  }, []);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setLocationPermission({ status } as Location.LocationPermissionResponse);
    } catch (error) {
      console.error('Location permission error:', error);
    }
  };

  const openNavigation = (latitude: number, longitude: number, address: string) => {
    const url = Platform.select({
      ios: `maps:${latitude},${longitude}`,
      android: `google.navigation:q=${latitude},${longitude}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
    });
    
    Linking.openURL(url).catch(() => {
      // Fallback to Google Maps web
      Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`);
    });
  };

  const generateMapUrl = (pickup_lat: number, pickup_lng: number, delivery_lat: number, delivery_lng: number) => {
    const center_lat = (pickup_lat + delivery_lat) / 2;
    const center_lng = (pickup_lng + delivery_lng) / 2;
    
    const markers = `&markers=color:blue%7Clabel:A%7C${pickup_lat},${pickup_lng}&markers=color:red%7Clabel:B%7C${delivery_lat},${delivery_lng}`;
    const path = `&path=color:0x0000ff%7Cweight:5%7C${pickup_lat},${pickup_lng}%7C${delivery_lat},${delivery_lng}`;
    
    return `https://maps.googleapis.com/maps/api/staticmap?center=${center_lat},${center_lng}&zoom=13&size=600x400${markers}${path}&key=AIzaSyBFw0Qbyq9zTFTd-tUY6dO3ePIhqe0fU9_U`;
  };

  useEffect(() => {
    if (isLoggedIn) {
      loadJobs();
      loadMyJobs();
    }
  }, [isLoggedIn]);

  const checkAuthStatus = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const userData = await AsyncStorage.getItem('user');
      
      if (token && userData) {
        setUser(JSON.parse(userData));
        setIsLoggedIn(true);
      }
    } catch (error) {
      console.error('Auth check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) {
      Alert.alert('Hata', 'Kullanıcı adı ve şifre gerekli');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      if (response.ok) {
        const data = await response.json();
        await AsyncStorage.setItem('token', data.access_token);
        await AsyncStorage.setItem('user', JSON.stringify(data.user));
        setUser(data.user);
        setIsLoggedIn(true);
        setUsername('');
        setPassword('');
      } else {
        const errorData = await response.json();
        Alert.alert('Giriş Hatası', errorData.detail || 'Giriş yapılamadı');
      }
    } catch (error) {
      Alert.alert('Hata', 'Bağlantı hatası');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.multiRemove(['token', 'user']);
    setIsLoggedIn(false);
    setUser(null);
    setJobs([]);
    setMyJobs([]);
    setSelectedJob(null);
  };

  const loadJobs = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/jobs/nearby`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        setJobs(data);
      }
    } catch (error) {
      console.error('Load jobs error:', error);
    }
  };

  const loadMyJobs = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/jobs/my-jobs`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        const data = await response.json();
        setMyJobs(data);
      }
    } catch (error) {
      console.error('Load my jobs error:', error);
    }
  };

  const acceptJob = async (jobId: string) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/jobs/${jobId}/accept`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (response.ok) {
        Alert.alert('Başarılı', 'İş kabul edildi');
        loadJobs();
        loadMyJobs();
        setActiveTab('my-jobs');
      } else {
        const errorData = await response.json();
        Alert.alert('Hata', errorData.detail || 'İş kabul edilemedi');
      }
    } catch (error) {
      Alert.alert('Hata', 'Bağlantı hatası');
      console.error(error);
    }
  };

  const updateJobStatus = async (jobId: string, status: string) => {
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await fetch(`${BACKEND_URL}/api/jobs/${jobId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });

      if (response.ok) {
        Alert.alert('Başarılı', 'Durum güncellendi');
        loadMyJobs();
        setSelectedJob(null);
      } else {
        const errorData = await response.json();
        Alert.alert('Hata', errorData.detail || 'Durum güncellenemedi');
      }
    } catch (error) {
      Alert.alert('Hata', 'Bağlantı hatası');
      console.error(error);
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'available': return 'Müsait';
      case 'accepted': return 'Kabul Edildi';
      case 'en_route': return 'Yolda';
      case 'delivered': return 'Teslim Edildi';
      case 'completed': return 'Tamamlandı';
      default: return status;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'available': return '#007AFF';
      case 'accepted': return '#FF9500';
      case 'en_route': return '#FF3B30';
      case 'delivered': return '#34C759';
      case 'completed': return '#8E8E93';
      default: return '#8E8E93';
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#007AFF" />
          <Text style={styles.loadingText}>Yükleniyor...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!isLoggedIn) {
    return (
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.container}
        >
          <ScrollView contentContainerStyle={styles.loginContainer}>
            <View style={styles.logoContainer}>
              <Ionicons name="bicycle" size={80} color="#007AFF" />
              <Text style={styles.appTitle}>Yuksi Temp</Text>
              <Text style={styles.appSubtitle}>Kurye Uygulaması</Text>
            </View>

            <View style={styles.formContainer}>
              <Text style={styles.label}>Kullanıcı Adı</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                placeholder="Kullanıcı adınızı girin"
                autoCapitalize="none"
                autoComplete="username"
              />

              <Text style={styles.label}>Şifre</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Şifrenizi girin"
                secureTextEntry
                autoComplete="password"
              />

              <TouchableOpacity 
                style={styles.loginButton} 
                onPress={handleLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.loginButtonText}>Giriş Yap</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (selectedJob) {
    const hasCoordinates = selectedJob.pickup_lat && selectedJob.pickup_lng && 
                          selectedJob.delivery_lat && selectedJob.delivery_lng;
    
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setSelectedJob(null)} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#007AFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>İş Detayı</Text>
          {hasCoordinates && (
            <TouchableOpacity onPress={() => setShowMap(!showMap)} style={styles.mapToggleButton}>
              <Ionicons name={showMap ? "list" : "map"} size={24} color="#007AFF" />
            </TouchableOpacity>
          )}
        </View>

        {showMap && hasCoordinates ? (
          <View style={styles.mapContainer}>
            <WebView
              style={styles.webviewMap}
              source={{
                html: `
                  <!DOCTYPE html>
                  <html>
                  <head>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.7.1/dist/leaflet.css" />
                    <style>
                      body { margin: 0; padding: 0; }
                      #map { width: 100%; height: 100vh; }
                      .custom-div-icon {
                        background: none;
                        border: none;
                      }
                      .pickup-marker {
                        width: 30px;
                        height: 30px;
                        background-color: #007AFF;
                        border: 2px solid white;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: white;
                        font-weight: bold;
                        font-size: 14px;
                        box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                      }
                      .delivery-marker {
                        width: 30px;
                        height: 30px;
                        background-color: #FF3B30;
                        border: 2px solid white;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: white;
                        font-weight: bold;
                        font-size: 14px;
                        box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                      }
                    </style>
                  </head>
                  <body>
                    <div id="map"></div>
                    <script src="https://unpkg.com/leaflet@1.7.1/dist/leaflet.js"></script>
                    <script>
                      try {
                        const pickup = [${selectedJob.pickup_lat}, ${selectedJob.pickup_lng}];
                        const delivery = [${selectedJob.delivery_lat}, ${selectedJob.delivery_lng}];
                        
                        // Calculate center point
                        const centerLat = (pickup[0] + delivery[0]) / 2;
                        const centerLng = (pickup[1] + delivery[1]) / 2;
                        
                        // Initialize map
                        const map = L.map('map').setView([centerLat, centerLng], 13);
                        
                        // Add OpenStreetMap tiles
                        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                          attribution: '© OpenStreetMap contributors'
                        }).addTo(map);
                        
                        // Custom pickup marker
                        const pickupIcon = L.divIcon({
                          className: 'custom-div-icon',
                          html: '<div class="pickup-marker">A</div>',
                          iconSize: [30, 30],
                          iconAnchor: [15, 15]
                        });
                        
                        // Custom delivery marker
                        const deliveryIcon = L.divIcon({
                          className: 'custom-div-icon',
                          html: '<div class="delivery-marker">B</div>',
                          iconSize: [30, 30],
                          iconAnchor: [15, 15]
                        });
                        
                        // Add markers
                        L.marker(pickup, {icon: pickupIcon})
                          .addTo(map)
                          .bindPopup('<b>Alış Noktası</b><br>${selectedJob.pickup_address}');
                        
                        L.marker(delivery, {icon: deliveryIcon})
                          .addTo(map)
                          .bindPopup('<b>Teslimat Noktası</b><br>${selectedJob.delivery_address}');
                        
                        // Draw a simple line between points
                        const routeLine = L.polyline([pickup, delivery], {
                          color: '#007AFF',
                          weight: 4,
                          opacity: 0.7
                        }).addTo(map);
                        
                        // Fit map to show both markers
                        const group = new L.featureGroup([
                          L.marker(pickup),
                          L.marker(delivery)
                        ]);
                        map.fitBounds(group.getBounds().pad(0.1));
                        
                      } catch (error) {
                        document.body.innerHTML = '<div style="padding:20px;text-align:center;color:#666;">Harita yüklenirken hata oluştu</div>';
                        console.error('Map loading error:', error);
                      }
                    </script>
                  </body>
                  </html>
                `
              }}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              startInLoadingState={true}
              renderLoading={() => (
                <View style={styles.mapLoadingContainer}>
                  <ActivityIndicator size="large" color="#007AFF" />
                  <Text style={styles.mapLoadingText}>Harita yükleniyor...</Text>
                </View>
              )}
            />
            
            <View style={styles.mapControls}>
              <TouchableOpacity 
                style={styles.navigationButton}
                onPress={() => openNavigation(selectedJob.pickup_lat!, selectedJob.pickup_lng!, selectedJob.pickup_address)}
              >
                <Ionicons name="navigate" size={20} color="white" />
                <Text style={styles.navigationButtonText}>Alış Noktasına Git</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.navigationButton, { backgroundColor: '#FF3B30' }]}
                onPress={() => openNavigation(selectedJob.delivery_lat!, selectedJob.delivery_lng!, selectedJob.delivery_address)}
              >
                <Ionicons name="flag" size={20} color="white" />
                <Text style={styles.navigationButtonText}>Teslimat Noktasına Git</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <ScrollView style={styles.jobDetailContainer}>
            <View style={styles.jobDetailCard}>
              <View style={styles.jobDetailHeader}>
                <Text style={styles.jobDetailTitle}>{selectedJob.name}</Text>
                <View style={[styles.statusBadge, { backgroundColor: getStatusColor(selectedJob.status) }]}>
                  <Text style={styles.statusBadgeText}>{getStatusText(selectedJob.status)}</Text>
                </View>
              </View>

              <Text style={styles.jobDetailDescription}>{selectedJob.description}</Text>

              <View style={styles.addressContainer}>
                <View style={styles.addressItem}>
                  <Ionicons name="location" size={20} color="#007AFF" />
                  <View style={styles.addressTextContainer}>
                    <Text style={styles.addressLabel}>Alış Adresi:</Text>
                    <Text style={styles.addressText}>{selectedJob.pickup_address}</Text>
                    {selectedJob.pickup_lat && selectedJob.pickup_lng && (
                      <TouchableOpacity 
                        style={styles.navigateButton}
                        onPress={() => openNavigation(selectedJob.pickup_lat!, selectedJob.pickup_lng!, selectedJob.pickup_address)}
                      >
                        <Ionicons name="navigate" size={16} color="#007AFF" />
                        <Text style={styles.navigateButtonText}>Navigasyon</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={styles.addressItem}>
                  <Ionicons name="flag" size={20} color="#FF3B30" />
                  <View style={styles.addressTextContainer}>
                    <Text style={styles.addressLabel}>Teslimat Adresi:</Text>
                    <Text style={styles.addressText}>{selectedJob.delivery_address}</Text>
                    {selectedJob.delivery_lat && selectedJob.delivery_lng && (
                      <TouchableOpacity 
                        style={styles.navigateButton}
                        onPress={() => openNavigation(selectedJob.delivery_lat!, selectedJob.delivery_lng!, selectedJob.delivery_address)}
                      >
                        <Ionicons name="navigate" size={16} color="#FF3B30" />
                        <Text style={styles.navigateButtonText}>Navigasyon</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={styles.addressItem}>
                  <Ionicons name="call" size={20} color="#34C759" />
                  <View style={styles.addressTextContainer}>
                    <Text style={styles.addressLabel}>Müşteri Telefon:</Text>
                    <Text style={styles.addressText}>{selectedJob.customer_phone}</Text>
                    <TouchableOpacity 
                      style={styles.navigateButton}
                      onPress={() => Linking.openURL(`tel:${selectedJob.customer_phone}`)}
                    >
                      <Ionicons name="call" size={16} color="#34C759" />
                      <Text style={styles.navigateButtonText}>Ara</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              {hasCoordinates && (
                <View style={styles.mapLinksContainer}>
                  <Text style={styles.mapLinksTitle}>Harita & Navigasyon</Text>
                  <View style={styles.mapLinksButtons}>
                    <TouchableOpacity 
                      style={styles.mapLinkButton}
                      onPress={() => setShowMap(true)}
                    >
                      <Ionicons name="map" size={20} color="white" />
                      <Text style={styles.mapLinkButtonText}>Haritada Görüntüle</Text>
                    </TouchableOpacity>
                    
                    <TouchableOpacity 
                      style={[styles.mapLinkButton, { backgroundColor: '#FF3B30' }]}
                      onPress={() => openNavigation(selectedJob.delivery_lat!, selectedJob.delivery_lng!, selectedJob.delivery_address)}
                    >
                      <Ionicons name="flag" size={20} color="white" />
                      <Text style={styles.mapLinkButtonText}>Teslimat Noktasına Git</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {selectedJob.status !== 'completed' && (
                <View style={styles.actionButtons}>
                  {selectedJob.status === 'accepted' && (
                    <TouchableOpacity 
                      style={[styles.statusButton, { backgroundColor: '#FF3B30' }]}
                      onPress={() => updateJobStatus(selectedJob.id, 'en_route')}
                    >
                      <Text style={styles.statusButtonText}>Yola Çık</Text>
                    </TouchableOpacity>
                  )}
                  
                  {selectedJob.status === 'en_route' && (
                    <TouchableOpacity 
                      style={[styles.statusButton, { backgroundColor: '#34C759' }]}
                      onPress={() => updateJobStatus(selectedJob.id, 'delivered')}
                    >
                      <Text style={styles.statusButtonText}>Teslim Edildi</Text>
                    </TouchableOpacity>
                  )}
                  
                  {selectedJob.status === 'delivered' && (
                    <TouchableOpacity 
                      style={[styles.statusButton, { backgroundColor: '#8E8E93' }]}
                      onPress={() => updateJobStatus(selectedJob.id, 'completed')}
                    >
                      <Text style={styles.statusButtonText}>İşi Tamamla</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </ScrollView>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Merhaba, {user?.name}</Text>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutButton}>
          <Ionicons name="log-out-outline" size={24} color="#FF3B30" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'available' && styles.activeTab]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabText, activeTab === 'available' && styles.activeTabText]}>
            Müsait İşler ({jobs.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'my-jobs' && styles.activeTab]}
          onPress={() => setActiveTab('my-jobs')}
        >
          <Text style={[styles.tabText, activeTab === 'my-jobs' && styles.activeTabText]}>
            İşlerim ({myJobs.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.jobsContainer}>
        {activeTab === 'available' ? (
          jobs.length > 0 ? (
            jobs.map((job) => (
              <View key={job.id} style={styles.jobCard}>
                <View style={styles.jobHeader}>
                  <Text style={styles.jobTitle}>{job.name}</Text>
                  <TouchableOpacity 
                    style={styles.acceptButton}
                    onPress={() => acceptJob(job.id)}
                  >
                    <Text style={styles.acceptButtonText}>Kabul Et</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.jobDescription}>{job.description}</Text>
                <View style={styles.jobAddresses}>
                  <Text style={styles.addressSmall}>📍 {job.pickup_address}</Text>
                  <Text style={styles.addressSmall}>🏁 {job.delivery_address}</Text>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons name="briefcase-outline" size={60} color="#8E8E93" />
              <Text style={styles.emptyText}>Şu anda müsait iş yok</Text>
            </View>
          )
        ) : (
          myJobs.length > 0 ? (
            myJobs.map((job) => (
              <TouchableOpacity 
                key={job.id} 
                style={styles.jobCard}
                onPress={() => setSelectedJob(job)}
              >
                <View style={styles.jobHeader}>
                  <Text style={styles.jobTitle}>{job.name}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: getStatusColor(job.status) }]}>
                    <Text style={styles.statusBadgeText}>{getStatusText(job.status)}</Text>
                  </View>
                </View>
                <Text style={styles.jobDescription}>{job.description}</Text>
                <View style={styles.jobAddresses}>
                  <Text style={styles.addressSmall}>📍 {job.pickup_address}</Text>
                  <Text style={styles.addressSmall}>🏁 {job.delivery_address}</Text>
                </View>
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons name="checkmark-circle-outline" size={60} color="#8E8E93" />
              <Text style={styles.emptyText}>Henüz kabul ettiğiniz iş yok</Text>
            </View>
          )
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#8E8E93',
  },
  loginContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 48,
  },
  appTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#007AFF',
    marginTop: 16,
  },
  appSubtitle: {
    fontSize: 16,
    color: '#8E8E93',
    marginTop: 8,
  },
  formContainer: {
    width: '100%',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  loginButton: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 32,
  },
  loginButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  logoutButton: {
    padding: 8,
  },
  backButton: {
    padding: 8,
  },
  mapToggleButton: {
    padding: 8,
  },
  placeholder: {
    width: 40,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  tab: {
    flex: 1,
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTab: {
    borderBottomColor: '#007AFF',
  },
  tabText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#8E8E93',
  },
  activeTabText: {
    color: '#007AFF',
  },
  jobsContainer: {
    flex: 1,
    padding: 16,
  },
  jobCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  jobTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#000',
    flex: 1,
  },
  jobDescription: {
    fontSize: 14,
    color: '#8E8E93',
    marginBottom: 12,
  },
  jobAddresses: {
    gap: 4,
  },
  addressSmall: {
    fontSize: 12,
    color: '#8E8E93',
  },
  acceptButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  acceptButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 100,
  },
  emptyText: {
    fontSize: 16,
    color: '#8E8E93',
    marginTop: 16,
    textAlign: 'center',
  },
  jobDetailContainer: {
    flex: 1,
    padding: 16,
  },
  jobDetailCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  jobDetailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  jobDetailTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
    flex: 1,
  },
  jobDetailDescription: {
    fontSize: 16,
    color: '#8E8E93',
    marginBottom: 24,
    lineHeight: 22,
  },
  addressContainer: {
    gap: 16,
    marginBottom: 24,
  },
  addressItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  addressTextContainer: {
    flex: 1,
  },
  addressLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000',
    marginBottom: 4,
  },
  addressText: {
    fontSize: 16,
    color: '#8E8E93',
    lineHeight: 20,
  },
  actionButtons: {
    gap: 12,
  },
  statusButton: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  statusButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  mapContainer: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  mapControls: {
    position: 'absolute',
    bottom: 20,
    left: 16,
    right: 16,
    gap: 12,
  },
  navigationButton: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  navigationButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  mapLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F2F2F7',
  },
  mapLoadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#8E8E93',
  },
  navigateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  navigateButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  mapLinksContainer: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  mapLinksTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 12,
  },
  mapLinksButtons: {
    gap: 8,
  },
  mapLinkButton: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 8,
  },
  mapLinkButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  mapContainer: {
    flex: 1,
  },
  webviewMap: {
    flex: 1,
  },
  mapControls: {
    position: 'absolute',
    bottom: 20,
    left: 16,
    right: 16,
    gap: 12,
  },
  navigationButton: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  navigationButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  mapLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F2F2F7',
  },
  mapLoadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#8E8E93',
  },
});