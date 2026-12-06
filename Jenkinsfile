pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        skipDefaultCheckout()
    }

    tools {
        nodejs 'NodeJS'
    }

    environment {
        IMAGE_NAME = 'bus-tracker:jenkins'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Verify Tools') {
            steps {
                sh 'node --version'
                sh 'npm --version'
                sh 'docker --version'
                sh 'docker compose version'
            }
        }

        stage('Install Dependencies') {
            steps {
                dir('backend') {
                    sh 'npm ci'
                }
            }
        }

        stage('Run Tests') {
            steps {
                dir('backend') {
                    sh 'npm test -- --runInBand'
                }
            }
        }

        stage('Build Docker Image') {
            steps {
                sh 'docker build -t $IMAGE_NAME .'
            }
        }

        stage('Verify Docker Image') {
            steps {
                sh 'docker image inspect $IMAGE_NAME'
            }
        }

        stage('Deploy Application') {
            steps {
                sh '''
                    export IMAGE=$IMAGE_NAME

                    export API_KEY="$(docker inspect bus-tracker-app-1 --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n 's/^API_KEY=//p')"

                    docker compose -p bus-tracker up -d --no-build --no-deps --force-recreate app
                '''
            }
        }

        stage('Health Check') {
            steps {
                sh '''
                    for i in $(seq 1 30); do
                        STATUS=$(docker inspect --format='{{.State.Health.Status}}' bus-tracker-app-1)

                        echo "Application health: $STATUS"

                        if [ "$STATUS" = "healthy" ]; then
                            echo "Deployment successful!"
                            exit 0
                        fi

                        sleep 5
                    done

                    echo "Application health check failed"
                    exit 1
                '''
            }
        }
    }

    post {
        success {
            echo 'CI/CD pipeline completed successfully!'
        }
        failure {
            echo 'Pipeline failed. Check console output.'
        }
    }
}