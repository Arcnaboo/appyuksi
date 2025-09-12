#!/usr/bin/env python3
"""
Comprehensive Backend Test Suite for Yuksi Temp Courier App
Tests all API endpoints with proper authentication flow
"""

import requests
import json
import sys
from datetime import datetime

# Backend URL from environment
BACKEND_URL = "https://yuksi-tasima.preview.emergentagent.com/api"

# Test data as specified in review request
TEST_USER = {
    "username": "test_courier",
    "password": "test123", 
    "name": "Test Courier",
    "phone": "+90 555 123 4567"
}

TEST_JOB = {
    "name": "Test Delivery Istanbul",
    "description": "Test delivery from Sultanahmet to Galata",
    "pickup_address": "Sultanahmet, Istanbul",
    "pickup_lat": 41.0082,
    "pickup_lng": 28.9784,
    "delivery_address": "Galata, Istanbul", 
    "delivery_lat": 41.0120,
    "delivery_lng": 28.9756,
    "customer_phone": "+90 555 987 6543"
}

class BackendTester:
    def __init__(self):
        self.session = requests.Session()
        self.jwt_token = None
        self.test_job_id = None
        self.results = []
        
    def log_result(self, test_name, success, message, details=None):
        """Log test result"""
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {test_name}: {message}")
        if details:
            print(f"   Details: {details}")
        
        self.results.append({
            "test": test_name,
            "success": success,
            "message": message,
            "details": details,
            "timestamp": datetime.now().isoformat()
        })
        
    def test_user_registration(self):
        """Test POST /api/register endpoint"""
        print("\n=== Testing User Registration ===")
        
        try:
            response = self.session.post(
                f"{BACKEND_URL}/register",
                json=TEST_USER,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get("username") == TEST_USER["username"]:
                    self.log_result("User Registration", True, "User registered successfully")
                    return True
                else:
                    self.log_result("User Registration", False, "Invalid response data", data)
                    return False
            elif response.status_code == 400 and "already registered" in response.text:
                self.log_result("User Registration", True, "User already exists (expected for repeat tests)")
                return True
            else:
                self.log_result("User Registration", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("User Registration", False, f"Request failed: {str(e)}")
            return False
    
    def test_user_login(self):
        """Test POST /api/login endpoint"""
        print("\n=== Testing User Login ===")
        
        try:
            response = self.session.post(
                f"{BACKEND_URL}/login",
                json={
                    "username": TEST_USER["username"],
                    "password": TEST_USER["password"]
                },
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get("access_token") and data.get("token_type") == "bearer":
                    self.jwt_token = data["access_token"]
                    user_data = data.get("user", {})
                    self.log_result("User Login", True, "Login successful, JWT token received", 
                                  f"User: {user_data.get('name')}")
                    return True
                else:
                    self.log_result("User Login", False, "Invalid response format", data)
                    return False
            else:
                self.log_result("User Login", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("User Login", False, f"Request failed: {str(e)}")
            return False
    
    def test_invalid_login(self):
        """Test login with invalid credentials"""
        print("\n=== Testing Invalid Login ===")
        
        try:
            response = self.session.post(
                f"{BACKEND_URL}/login",
                json={
                    "username": TEST_USER["username"],
                    "password": "wrong_password"
                },
                timeout=10
            )
            
            if response.status_code == 401:
                self.log_result("Invalid Login", True, "Correctly rejected invalid credentials")
                return True
            else:
                self.log_result("Invalid Login", False, f"Expected 401, got {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Invalid Login", False, f"Request failed: {str(e)}")
            return False
    
    def test_get_profile(self):
        """Test GET /api/profile endpoint with JWT"""
        print("\n=== Testing Get Profile ===")
        
        if not self.jwt_token:
            self.log_result("Get Profile", False, "No JWT token available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.jwt_token}"}
            response = self.session.get(
                f"{BACKEND_URL}/profile",
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get("username") == TEST_USER["username"]:
                    self.log_result("Get Profile", True, "Profile retrieved successfully", 
                                  f"Name: {data.get('name')}, Phone: {data.get('phone')}")
                    return True
                else:
                    self.log_result("Get Profile", False, "Invalid profile data", data)
                    return False
            else:
                self.log_result("Get Profile", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Get Profile", False, f"Request failed: {str(e)}")
            return False
    
    def test_unauthorized_access(self):
        """Test protected endpoint without JWT token"""
        print("\n=== Testing Unauthorized Access ===")
        
        try:
            response = self.session.get(
                f"{BACKEND_URL}/profile",
                timeout=10
            )
            
            if response.status_code == 401 or response.status_code == 403:
                self.log_result("Unauthorized Access", True, "Correctly rejected request without token")
                return True
            else:
                self.log_result("Unauthorized Access", False, f"Expected 401/403, got {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Unauthorized Access", False, f"Request failed: {str(e)}")
            return False
    
    def test_create_job(self):
        """Test POST /api/jobs endpoint"""
        print("\n=== Testing Job Creation ===")
        
        try:
            response = self.session.post(
                f"{BACKEND_URL}/jobs",
                json=TEST_JOB,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get("job_id"):
                    self.test_job_id = data["job_id"]
                    self.log_result("Job Creation", True, "Job created successfully", 
                                  f"Job ID: {self.test_job_id}")
                    return True
                else:
                    self.log_result("Job Creation", False, "No job_id in response", data)
                    return False
            else:
                self.log_result("Job Creation", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Job Creation", False, f"Request failed: {str(e)}")
            return False
    
    def test_get_nearby_jobs(self):
        """Test GET /api/jobs/nearby endpoint"""
        print("\n=== Testing Get Nearby Jobs ===")
        
        if not self.jwt_token:
            self.log_result("Get Nearby Jobs", False, "No JWT token available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.jwt_token}"}
            response = self.session.get(
                f"{BACKEND_URL}/jobs/nearby",
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    available_jobs = [job for job in data if job.get("status") == "available"]
                    self.log_result("Get Nearby Jobs", True, f"Retrieved {len(data)} jobs, {len(available_jobs)} available")
                    return True
                else:
                    self.log_result("Get Nearby Jobs", False, "Response is not a list", data)
                    return False
            else:
                self.log_result("Get Nearby Jobs", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Get Nearby Jobs", False, f"Request failed: {str(e)}")
            return False
    
    def test_accept_job(self):
        """Test POST /api/jobs/{job_id}/accept endpoint"""
        print("\n=== Testing Job Acceptance ===")
        
        if not self.jwt_token:
            self.log_result("Job Acceptance", False, "No JWT token available")
            return False
            
        if not self.test_job_id:
            self.log_result("Job Acceptance", False, "No test job ID available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.jwt_token}"}
            response = self.session.post(
                f"{BACKEND_URL}/jobs/{self.test_job_id}/accept",
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if "accepted successfully" in data.get("message", "").lower():
                    self.log_result("Job Acceptance", True, "Job accepted successfully")
                    return True
                else:
                    self.log_result("Job Acceptance", False, "Unexpected response message", data)
                    return False
            else:
                self.log_result("Job Acceptance", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Job Acceptance", False, f"Request failed: {str(e)}")
            return False
    
    def test_job_status_updates(self):
        """Test PUT /api/jobs/{job_id}/status endpoint with different statuses"""
        print("\n=== Testing Job Status Updates ===")
        
        if not self.jwt_token:
            self.log_result("Job Status Updates", False, "No JWT token available")
            return False
            
        if not self.test_job_id:
            self.log_result("Job Status Updates", False, "No test job ID available")
            return False
        
        statuses = ["en_route", "delivered", "completed"]
        headers = {"Authorization": f"Bearer {self.jwt_token}"}
        
        for status in statuses:
            try:
                response = self.session.put(
                    f"{BACKEND_URL}/jobs/{self.test_job_id}/status",
                    json={"status": status},
                    headers=headers,
                    timeout=10
                )
                
                if response.status_code == 200:
                    data = response.json()
                    if "updated successfully" in data.get("message", "").lower():
                        self.log_result(f"Status Update ({status})", True, f"Status updated to {status}")
                    else:
                        self.log_result(f"Status Update ({status})", False, "Unexpected response", data)
                        return False
                else:
                    self.log_result(f"Status Update ({status})", False, f"HTTP {response.status_code}", response.text)
                    return False
                    
            except Exception as e:
                self.log_result(f"Status Update ({status})", False, f"Request failed: {str(e)}")
                return False
        
        return True
    
    def test_get_my_jobs(self):
        """Test GET /api/jobs/my-jobs endpoint"""
        print("\n=== Testing Get My Jobs ===")
        
        if not self.jwt_token:
            self.log_result("Get My Jobs", False, "No JWT token available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.jwt_token}"}
            response = self.session.get(
                f"{BACKEND_URL}/jobs/my-jobs",
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    my_jobs = len(data)
                    completed_jobs = len([job for job in data if job.get("status") == "completed"])
                    self.log_result("Get My Jobs", True, f"Retrieved {my_jobs} jobs, {completed_jobs} completed")
                    return True
                else:
                    self.log_result("Get My Jobs", False, "Response is not a list", data)
                    return False
            else:
                self.log_result("Get My Jobs", False, f"HTTP {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Get My Jobs", False, f"Request failed: {str(e)}")
            return False
    
    def test_invalid_job_status(self):
        """Test invalid job status update"""
        print("\n=== Testing Invalid Job Status ===")
        
        if not self.jwt_token or not self.test_job_id:
            self.log_result("Invalid Job Status", False, "Missing JWT token or job ID")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.jwt_token}"}
            response = self.session.put(
                f"{BACKEND_URL}/jobs/{self.test_job_id}/status",
                json={"status": "invalid_status"},
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 400:
                self.log_result("Invalid Job Status", True, "Correctly rejected invalid status")
                return True
            else:
                self.log_result("Invalid Job Status", False, f"Expected 400, got {response.status_code}", response.text)
                return False
                
        except Exception as e:
            self.log_result("Invalid Job Status", False, f"Request failed: {str(e)}")
            return False
    
    def run_all_tests(self):
        """Run all backend tests in sequence"""
        print("🚀 Starting Yuksi Temp Backend API Tests")
        print(f"Backend URL: {BACKEND_URL}")
        print("=" * 60)
        
        # Test sequence following authentication flow
        tests = [
            self.test_user_registration,
            self.test_user_login,
            self.test_invalid_login,
            self.test_unauthorized_access,
            self.test_get_profile,
            self.test_create_job,
            self.test_get_nearby_jobs,
            self.test_accept_job,
            self.test_job_status_updates,
            self.test_get_my_jobs,
            self.test_invalid_job_status
        ]
        
        passed = 0
        failed = 0
        
        for test in tests:
            try:
                if test():
                    passed += 1
                else:
                    failed += 1
            except Exception as e:
                print(f"❌ FAIL {test.__name__}: Unexpected error - {str(e)}")
                failed += 1
        
        # Summary
        print("\n" + "=" * 60)
        print("🏁 TEST SUMMARY")
        print("=" * 60)
        print(f"✅ Passed: {passed}")
        print(f"❌ Failed: {failed}")
        print(f"📊 Total: {passed + failed}")
        
        if failed == 0:
            print("🎉 ALL TESTS PASSED!")
            return True
        else:
            print(f"⚠️  {failed} TESTS FAILED")
            return False

def main():
    """Main test execution"""
    tester = BackendTester()
    success = tester.run_all_tests()
    
    # Save detailed results
    with open('/app/backend_test_results.json', 'w') as f:
        json.dump({
            "timestamp": datetime.now().isoformat(),
            "backend_url": BACKEND_URL,
            "total_tests": len(tester.results),
            "passed": len([r for r in tester.results if r["success"]]),
            "failed": len([r for r in tester.results if not r["success"]]),
            "results": tester.results
        }, f, indent=2)
    
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())