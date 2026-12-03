package authsvc

import (
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type accessClaims struct {
	UserID      string `json:"uid"`
	Email       string `json:"email,omitempty"`
	IsAnonymous bool   `json:"anon"`
	jwt.RegisteredClaims
}

func (s *Service) signAccessToken(userID, email string, isAnonymous bool) (string, error) {
	now := time.Now()
	claims := accessClaims{
		UserID:      userID,
		Email:       email,
		IsAnonymous: isAnonymous,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(s.cfg.AccessTokenTTL)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(s.cfg.AuthJWTSecret))
}

func (s *Service) parseAccessToken(raw string) (accessClaims, error) {
	var claims accessClaims
	token, err := jwt.ParseWithClaims(raw, &claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method")
		}
		return []byte(s.cfg.AuthJWTSecret), nil
	})
	if err != nil || !token.Valid {
		return accessClaims{}, fmt.Errorf("invalid access token: %w", err)
	}
	return claims, nil
}
