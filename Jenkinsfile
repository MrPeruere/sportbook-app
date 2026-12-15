pipeline {
    agent any

    environment {
        REGISTRY = 'ghcr.io/sportbook'
        IMAGE_TAG = "${env.BUILD_NUMBER}"
    }

    stages {
        stage('1. Checkout') {
            steps {
                checkout scm
            }
        }

        stage('2. Typecheck & Build') {
            steps {
                sh 'npm ci'
                sh 'npm run typecheck'
                sh 'npm --prefix frontend ci'
                sh 'npm --prefix frontend run build'
            }
        }

        stage('3. Integration Tests') {
            steps {
                sh 'npm run test:integration'
            }
        }

        stage('4. Docker Build') {
            steps {
                sh "docker build -f Dockerfile.service --build-arg SERVICE_ENTRY=services/auth-service/index.ts -t ${REGISTRY}/auth-service:${IMAGE_TAG} ."
                sh "docker build -f Dockerfile.service --build-arg SERVICE_ENTRY=services/facility-service/index.ts -t ${REGISTRY}/facility-service:${IMAGE_TAG} ."
                sh "docker build -f Dockerfile.service --build-arg SERVICE_ENTRY=services/booking-service/index.ts -t ${REGISTRY}/booking-service:${IMAGE_TAG} ."
                sh "docker build -f Dockerfile.service --build-arg SERVICE_ENTRY=services/api-gateway/index.ts -t ${REGISTRY}/api-gateway:${IMAGE_TAG} ."
                sh "docker build -f frontend/Dockerfile -t ${REGISTRY}/frontend:${IMAGE_TAG} ./frontend"
            }
        }

        stage('5. Deploy (Kubernetes)') {
            steps {
                sh 'kubectl apply -f k8s/namespace.yaml'
                sh 'kubectl apply -f k8s/config-secret.yaml'
                sh 'kubectl apply -f k8s/datastores.yaml'
                sh 'kubectl apply -f k8s/services.yaml'
                sh 'kubectl apply -f k8s/ingress-hpa.yaml'
                sh 'kubectl rollout status deployment/api-gateway -n sportbook --timeout=120s'
            }
        }
    }

    post {
        always {
            cleanWs()
        }
    }
}
